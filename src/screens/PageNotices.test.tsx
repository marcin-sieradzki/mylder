import '@mylder/perron/tokens.css'
import { act, render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import da from '../i18n/da.json'
import en from '../i18n/en.json'
import type { Lang } from '../i18n/lang'
import { liveAircraft } from '../map/aircraft'
import { liveSnapshot } from '../map/live'
import type { AircraftSnapshot } from '../tracker/aircraft/index'
import type { Snapshot } from '../tracker/index'
import { MapScreen } from './MapScreen'
import { Providers } from './Providers'

// The page notices over the map (docs/screens.md, "Page notices"), from saved snapshots of the
// recordings. The server's clock is set through the offset the poll would have read from the
// answer's date header, so each notice is seen at a chosen moment of the recording.

const saved = (name: string, recording: string): Snapshot =>
  JSON.parse(
    readFileSync(join(process.cwd(), 'recordings', recording, 'snapshots', name), 'utf8'),
  ) as Snapshot

/** The timetable routes as the server answers them on the timetable source's saved run. */
const timetableRoutes = async (input: RequestInfo | URL): Promise<Response> => {
  const folder = join(process.cwd(), 'recordings', 'timetable-source', 'timetable')
  const manifest = JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8')) as {
    version: string
    files: Record<string, string>
  }
  const [, version, file] = /^\/api\/timetable\/([^/]+)\/(\w+)$/.exec(String(input)) ?? []
  if (version !== manifest.version) return new Response(null, { status: 404 })
  const body =
    file === 'manifest'
      ? JSON.stringify(manifest)
      : readFileSync(join(folder, manifest.files[file]), 'utf8')
  return new Response(body, { headers: { 'content-type': 'application/json' } })
}

const renderScreen = (lang: Lang) =>
  render(
    <Providers lang={lang} dictionary={lang === 'da' ? da : en}>
      <MapScreen />
    </Providers>,
  )

/** The offset that makes the server's clock read `iso` now. */
const serverClockAt = (iso: string) => Date.parse(iso) - Date.now()

/** A snapshot landed, read with the server's clock at `iso`. */
const land = (snapshot: Snapshot, iso = '2026-06-16T05:23:10Z') =>
  act(() =>
    liveSnapshot.update({ snapshot, clockOffset: serverClockAt(iso), failingSince: undefined }),
  )

/** The notices' words, top to bottom: the statuses outside the City sheet, which has its own. */
const notices = () =>
  screen
    .queryAllByRole('status')
    .filter((status) => !status.closest('[role="dialog"]'))
    .map((notice) => notice.textContent)

const updatedLine = () => within(screen.getByRole('banner')).getByText(/^(Updated|Opdateret) /)

/** The timetable source's fourth minute, fetched at 07:23:00 in Copenhagen, as production serves it. */
const live = (): Snapshot => saved('0004.json', 'timetable-source')

beforeEach(() => {
  window.history.replaceState(null, '', '/en')
  vi.stubGlobal('fetch', timetableRoutes)
})

/** The aircraft recording's first snapshot, from `provider`. */
const aircraft = (provider: AircraftSnapshot['provider']): AircraftSnapshot => ({
  ...(JSON.parse(
    readFileSync(
      join(process.cwd(), 'recordings', 'weekday', 'answers', 'aircraft', '0001.json'),
      'utf8',
    ),
  ) as AircraftSnapshot),
  provider,
})

afterEach(() => {
  liveSnapshot.update({ snapshot: undefined, failingSince: undefined, clockOffset: 0 })
  liveAircraft.update({ snapshot: undefined })
  vi.unstubAllGlobals()
})

describe('the timetable source', () => {
  /** Its last saved minute, built at 07:25:00 in Copenhagen with no call made. */
  const onTimetable = () => saved('0006.json', 'timetable-source')

  it('shows no banner: the legend, About and the panels say vehicles are placed from it', () => {
    land(onTimetable(), '2026-06-16T05:25:20Z')
    const { unmount } = renderScreen('en')
    expect(notices()).toEqual([])
    expect(updatedLine()).toHaveTextContent('Updated 07:25:00')
    unmount()
    renderScreen('da')
    expect(notices()).toEqual([])
    expect(updatedLine()).toHaveTextContent('Opdateret 07:25:00')
  })

  it('says nothing of live planes, and that recorded ones are recorded', () => {
    land(onTimetable(), '2026-06-16T05:25:20Z')
    act(() => liveAircraft.update({ snapshot: aircraft('adsb.lol') }))
    const { unmount } = renderScreen('en')
    expect(notices()).toEqual([])
    act(() => liveAircraft.update({ snapshot: aircraft('recording') }))
    expect(notices()).toEqual(['Planes: recorded adsb.lol data.'])
    unmount()
    renderScreen('da')
    expect(notices()).toEqual(['Fly: optagne data fra adsb.lol.'])
  })

  it('says nothing of the planes before their feed has answered', () => {
    land(onTimetable(), '2026-06-16T05:25:20Z')
    const { fetched, nextDue, pollInterval } = aircraft('recording')
    const unanswered: AircraftSnapshot = {
      fetched,
      nextDue,
      pollInterval,
      health: { status: 'error', kind: 'timeout', since: fetched },
      aircraft: [],
    }
    act(() => liveAircraft.update({ snapshot: unanswered }))
    renderScreen('en')
    expect(notices()).toEqual([])
  })

  it('never shows Paused, however long after the snapshot was built', () => {
    // Hours after its run: no call is made, so nothing can pause.
    land(onTimetable(), '2026-06-16T09:25:00Z')
    const { unmount } = renderScreen('en')
    expect(notices()).toEqual([])
    expect(updatedLine()).toHaveTextContent('Updated 07:25:00')
    expect(updatedLine()).not.toHaveTextContent('paused')
    unmount()
    renderScreen('da')
    expect(notices()).toEqual([])
    expect(updatedLine()).not.toHaveTextContent('sat på pause')
  })

  it('keeps the timetable notice while the timetable has under 7 days left', () => {
    const snapshot = onTimetable()
    const { timetable } = snapshot.status
    land(
      {
        ...snapshot,
        timetableRunningOut: true,
        status: {
          ...snapshot.status,
          timetable: { ...timetable, last: '2026-08-26', daysLeft: 6 },
        },
      },
      '2026-08-21T10:00:00Z',
    )
    renderScreen('en')
    expect(notices()).toEqual([
      'The timetable ends on 26 August. Without a new one, the map has no trips after that.',
    ])
  })
})

describe('the timetable source with SIRI-ET’s delays', () => {
  /** The SIRI-ET recording's second saved minute, built at 09:22:00 in Copenhagen. */
  const withDelays = () => saved('0002.json', 'siri-et')

  it('shows no banner', () => {
    land(withDelays(), '2026-10-31T08:22:20Z')
    const { unmount } = renderScreen('en')
    expect(notices()).toEqual([])
    expect(updatedLine()).toHaveTextContent('Updated 09:22:00')
    unmount()
    renderScreen('da')
    expect(notices()).toEqual([])
  })

  it('shows no Paused notice when the delays go quiet', () => {
    // 09:28:00, over 5 min after the feed's last message, at 09:21:52: Mylder's card in
    // Disruptions says so, and nothing pauses, since the transit asks Rejseplanen nothing.
    land(withDelays(), '2026-10-31T08:28:00Z')
    renderScreen('en')
    expect(notices()).toEqual([])
  })
})

/** The browser's polls failing since `iso` on the server's clock. */
const failingFrom = (iso: string) =>
  act(() =>
    liveSnapshot.update({ failingSince: Date.parse(iso) - (liveSnapshot.get().clockOffset ?? 0) }),
  )

describe('the Disconnected notice', () => {
  it('shows at once when a poll fails, naming the last data, and the Updated line keeps its time', () => {
    land(live())
    renderScreen('en')
    expect(updatedLine()).toHaveTextContent('Updated 07:23:00')
    // The next poll, due at 07:24:00 and a jitter, failed at 07:24:03 on the server's clock.
    failingFrom('2026-06-16T05:24:03Z')
    expect(notices()).toEqual([
      'No connection since 07:24. Vehicles move on the last data from 07:23:00.',
    ])
    expect(updatedLine()).toHaveTextContent('Updated 07:23:00')
  })

  it('says it in Danish, and clears on the next good poll', () => {
    land(live())
    renderScreen('da')
    failingFrom('2026-06-16T05:24:03Z')
    expect(notices()).toEqual([
      'Ingen forbindelse siden 07:24. Køretøjerne bevæger sig på de seneste data fra 07:23:00.',
    ])
    land(saved('0005.json', 'timetable-source'), '2026-06-16T05:24:31Z')
    expect(notices()).toEqual([])
    expect(updatedLine()).toHaveTextContent('Opdateret 07:24:00')
  })

  it('names only the time when no snapshot has landed yet', () => {
    act(() => liveSnapshot.update({ clockOffset: serverClockAt('2026-06-16T05:20:02Z') }))
    failingFrom('2026-06-16T05:20:02Z')
    renderScreen('en')
    expect(notices()).toEqual(['No connection since 07:20.'])
  })
})

describe('the timetable notice', () => {
  /** The timetable source's fourth minute, with `daysLeft` of service left in its timetable. */
  const runningOut = (daysLeft: number): Snapshot => {
    const snapshot = live()
    const { timetable } = snapshot.status
    return {
      ...snapshot,
      timetableRunningOut: true,
      status: { ...snapshot.status, timetable: { ...timetable, last: '2026-08-26', daysLeft } },
    }
  }

  it('shows while the snapshot says the timetable is running out, before it has loaded', () => {
    land(runningOut(6), '2026-08-21T10:00:00Z')
    renderScreen('en')
    expect(notices()).toEqual([
      'The timetable ends on 26 August. Without a new one, the map has no trips after that.',
    ])
  })

  it('is not there while the snapshot doesn’t say so, whatever the page’s clock', async () => {
    land(live(), '2026-08-21T10:00:00Z')
    renderScreen('en')
    // Wait for the snapshot's timetable to load.
    await screen.findByRole('group', { name: 'Filters' })
    expect(notices()).toEqual([])
  })

  it('says it in Danish, and says when it has ended', () => {
    land(runningOut(1), '2026-08-26T21:59:00Z')
    renderScreen('da')
    expect(notices()).toEqual([
      'Køreplanen slutter 26. august. Uden en ny har kortet ingen ture derefter.',
    ])
    // Midnight in Copenhagen: the last covered day is over.
    land(runningOut(0), '2026-08-26T22:00:00Z')
    expect(notices()).toEqual([
      'Køreplanen sluttede 26. august. Uden en ny har kortet ingen ture at vise.',
    ])
  })
})
