import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import da from '../i18n/da.json'
import en from '../i18n/en.json'
import type { Lang } from '../i18n/lang'
import { liveSnapshot } from '../map/live'
import { mapView, openPanel } from '../map/view'
import { timetableRoutesOf } from '../test/timetableRoutes'
import type { Snapshot } from '../tracker/index'
import { DisruptionList } from './DisruptionList'
import { Providers } from './Providers'

// The Disruptions tab (docs/screens.md, "Disruptions") on the SIRI-ET recording's second minute,
// 09:22:00 in Copenhagen on Saturday 31 October 2026, the delays' last message at 09:21:52: two
// 102A buses cancelled, both due at their next stop at 09:22, and 13 trips skipping stops ahead,
// the A train to Køge St. seven of them and twelve buses one or two each.
const minute2 = JSON.parse(
  readFileSync(join(process.cwd(), 'recordings', 'siri-et', 'snapshots', '0002.json'), 'utf8'),
) as Snapshot

/** Shows the tab in `lang` on `snapshot`, the server's clock `after` ms past its fetch. */
async function show(lang: Lang, snapshot: Snapshot = minute2, after = 20_000) {
  act(() =>
    liveSnapshot.update({
      snapshot,
      lastGoodPoll: Date.now(),
      clockOffset: snapshot.fetched + after - Date.now(),
    }),
  )
  render(
    <Providers lang={lang} dictionary={lang === 'da' ? da : en}>
      <DisruptionList />
    </Providers>,
  )
  // The timetable's network, which names the stops, lands from its route.
  await screen.findByRole('heading', { name: lang === 'da' ? 'Aflyste ture' : 'Cancelled trips' })
}

/** A trip as SIRI-ET would have sent it with nothing cancelled. */
const uncancelled = (trip: Snapshot['trips'][number]) => {
  const { cancelled, cancelledCalls, ...rest } = trip
  void cancelled
  void cancelledCalls
  return rest
}

const list = (name: string) => screen.getByRole('list', { name })
const rows = (name: string) => within(list(name)).getAllByRole('listitem')

beforeEach(() => {
  window.history.replaceState(null, '', '/en?tab=disruptions')
  vi.stubGlobal('fetch', timetableRoutesOf('siri-et'))
})

afterEach(() => {
  cleanup()
  act(() => openPanel(undefined))
  liveSnapshot.update({ snapshot: undefined, lastGoodPoll: undefined, clockOffset: 0 })
  vi.unstubAllGlobals()
})

describe('the Disruptions tab with SIRI-ET’s delays', () => {
  it('lists the cancelled trips, each with the stop and time it was due at', async () => {
    await show('en')
    expect(rows('Cancelled trips').map((row) => row.textContent)).toEqual([
      '102AHerfølge HolmebækskolenWas due at Møllebækvej (Tessebøllevej) at 09:22',
      '102AKøge St.Was due at Præstebanken (Hestehavevej) at 09:22',
    ])
  })

  it('lists the trips skipping stops ahead, each with the stops it skips', async () => {
    await show('en')
    const skipping = rows('Trips skipping stops')
    expect(skipping).toHaveLength(13)
    // The trains first, as the Vehicles list orders the modes.
    expect(skipping[0]).toHaveTextContent(
      "AKøge St.Doesn't stop at Greve St., Karlslunde St., Solrød Strand St., Jersie St., Køge Nord St., Ølby St. and Køge St.",
    )
    expect(skipping.find((row) => row.textContent?.startsWith('77Bella Center'))).toHaveTextContent(
      "Doesn't stop at Brydes Allé (Sundholmsvej)",
    )
  })

  it('names each row’s button for its trip and what is cancelled, and opens the trip', async () => {
    const user = userEvent.setup()
    await show('en')
    const [first] = rows('Cancelled trips')
    const button = within(first).getByRole('button', {
      name: 'Bus 102A to Herfølge Holmebækskolen, cancelled',
    })
    expect(
      within(rows('Trips skipping stops')[0]).getByRole('button', {
        name: /^S-tog A to Køge St\., doesn't stop at Greve St\., /,
      }),
    ).toBeInTheDocument()
    await user.click(button)
    expect(mapView.get().panel).toEqual({
      kind: 'trip',
      id: 'bus.102A.4a8f8e09fc.20261031.0904',
    })
  })

  it('says where the cancellations come from and when SIRI-ET last sent', async () => {
    await show('en')
    expect(screen.getByText("Rejseplanen's cancellations · updated 09:21")).toBeInTheDocument()
  })

  it('lists only the modes the filters show', async () => {
    window.history.replaceState(null, '', '/en?tab=disruptions&hide=bus')
    act(() =>
      liveSnapshot.update({
        snapshot: minute2,
        lastGoodPoll: Date.now(),
        clockOffset: minute2.fetched + 20_000 - Date.now(),
      }),
    )
    render(
      <Providers lang="en" dictionary={en}>
        <DisruptionList />
      </Providers>,
    )
    await screen.findByRole('heading', { name: 'Trips skipping stops' })
    expect(screen.queryByRole('heading', { name: 'Cancelled trips' })).not.toBeInTheDocument()
    expect(rows('Trips skipping stops')).toHaveLength(1)
  })

  it('says so once when nothing is cancelled, and shows no message, no Later and no footer of checks', async () => {
    const calm: Snapshot = {
      ...minute2,
      trips: minute2.trips.map(uncancelled),
    }
    act(() =>
      liveSnapshot.update({
        snapshot: calm,
        lastGoodPoll: Date.now(),
        clockOffset: calm.fetched + 20_000 - Date.now(),
      }),
    )
    render(
      <Providers lang="en" dictionary={en}>
        <DisruptionList />
      </Providers>,
    )
    expect(await screen.findByText('No trip or stop is cancelled now.')).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    for (const gone of ['Later', 'Active now', 'Messages from Rejseplanen', 'Show on map']) {
      expect(document.body).not.toHaveTextContent(gone)
    }
  })

  it('puts the quiet feed’s card first, above the cancellations it can no longer vouch for', async () => {
    await show('en', minute2, minute2.updates.lastMessage! + 6 * 60_000 - minute2.fetched)
    const cards = list('From Mylder')
    expect(cards).toHaveTextContent('Delays from Rejseplanen not updated since 09:21')
    expect(
      cards.compareDocumentPosition(list('Cancelled trips')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('says it all in Danish', async () => {
    window.history.replaceState(null, '', '/da?tab=disruptions')
    await show('da')
    expect(rows('Aflyste ture')[0]).toHaveTextContent(
      'Skulle have været ved Møllebækvej (Tessebøllevej) kl. 09:22',
    )
    expect(rows('Ture der springer stop over')[0]).toHaveTextContent(
      'Stopper ikke ved Greve St., Karlslunde St., Solrød Strand St., Jersie St., Køge Nord St., Ølby St. og Køge St.',
    )
    expect(
      within(rows('Aflyste ture')[0]).getByRole('button', {
        name: 'Bus 102A mod Herfølge Holmebækskolen, aflyst',
      }),
    ).toBeInTheDocument()
    expect(screen.getByText('Rejseplanens aflysninger · opdateret 09:21')).toBeInTheDocument()
  })
})

describe('the Disruptions tab with the delays off', () => {
  it('says the cancellations come with the delays, in both languages', async () => {
    const off: Snapshot = {
      ...minute2,
      updates: { kind: 'off', fresh: false, withUpdate: {}, unmatched: {} },
      trips: minute2.trips.map(uncancelled),
    }
    for (const [lang, sentence] of [
      ['en', "Cancellations come with Rejseplanen's delays, which are off on this map."],
      ['da', 'Aflysninger kommer med Rejseplanens forsinkelser, som er slået fra på dette kort.'],
    ] as const) {
      act(() => liveSnapshot.update({ snapshot: off, lastGoodPoll: Date.now(), clockOffset: 0 }))
      render(
        <Providers lang={lang} dictionary={lang === 'da' ? da : en}>
          <DisruptionList />
        </Providers>,
      )
      expect(await screen.findByText(sentence)).toBeInTheDocument()
      expect(screen.queryByText(/updated|opdateret/)).not.toBeInTheDocument()
      cleanup()
    }
  })
})
