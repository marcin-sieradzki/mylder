import '@mylder/perron/tokens.css'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import da from '../i18n/da.json'
import en from '../i18n/en.json'
import type { Lang } from '../i18n/lang'
import { liveSnapshot } from '../map/live'
import { vehicleSpotlight } from '../map/spotlight'
import { openPanel } from '../map/view'
import type { Snapshot, SnapshotTrip, TripDetail } from '../tracker/index'
import { MapScreen } from './MapScreen'
import { Providers } from './Providers'

// A vehicle's detail from the timetable source's saved run: its snapshots, its timetable, and the
// trip route's answers saved at the start of its second minute, 07:21:00 in Copenhagen. jsdom has
// no server: the routes answer from those files, and a test changes one where the run shows no
// such case, such as a delay from SIRI-ET. Each state is the one the browser's clock gives the
// snapshot's trip.
const ON_TIMETABLE = join(process.cwd(), 'recordings', 'timetable-source')
const read = (path: string): unknown => JSON.parse(readFileSync(join(ON_TIMETABLE, path), 'utf8'))
const minute = (file: string) => read(`snapshots/${file}`) as Snapshot
const saved = (key: string) => read(`answers/trips/${key}.json`) as TripDetail

/**
 * A saved answer from the timetable as made against a snapshot with another delay for its trip, in
 * seconds, or none: every call shifted by it, as such an answer's are, or by none.
 */
function delayedBy(answer: TripDetail, delay?: number): TripDetail {
  const { delay: _, ...rest } = answer
  const calls = answer.calls.map(({ expectedArrival: _a, expectedDeparture: _d, ...call }) =>
    delay === undefined
      ? call
      : {
          ...call,
          expectedArrival: call.arrival + delay * 1000,
          expectedDeparture: call.departure + delay * 1000,
        },
  )
  return { ...rest, ...(delay === undefined ? {} : { delay }), calls }
}

/** Fetched at 07:21:00, the saved answers' minute: every trip Timetable only. */
const minute2 = minute('0002.json')
/** Fetched at 07:25:00, with the 07:30 bus Waiting at its first stop. */
const minute6 = minute('0006.json')
/** Line A to Hillerød St. */
const A_ESTIMATED = 's-tog.A.0bc307e3eb.20260616.0707'
/** Bus 5C to Husum Torv. */
const BUS_ESTIMATED = 'bus.5C.32331e0e20.20260616.0707'
/** M1 to Vestamager, on its interval. */
const M1 = 'metro.M1.7f21f99145.20260616.0707'
/** Bus 991 to Teglholmen, Timetable only, Waiting at Orientkaj St. from 07:25 to leave at 07:30. */
const BUS_WAITING = 'bus.991.7ce514fd98.20260616.0730'

/** The trip route's answers by key; a trip missing here is a 404. */
let answers: Map<string, TripDetail>

const timetable = read('timetable/manifest.json') as {
  version: string
  files: Record<string, string>
}

/** The trip route from the saved answers, and the timetable routes from the saved files. */
const routes = async (input: RequestInfo | URL): Promise<Response> => {
  const url = String(input)
  const [, key] = /^\/api\/trips\/([^/]+)$/.exec(url) ?? []
  if (key !== undefined) {
    const answer = answers.get(decodeURIComponent(key))
    return answer
      ? Response.json(answer)
      : Response.json({ error: 'unknown trip' }, { status: 404 })
  }
  const [, version, file] = /^\/api\/timetable\/([^/]+)\/(\w+)$/.exec(url) ?? []
  if (version !== timetable.version) return new Response(null, { status: 404 })
  return file === 'manifest'
    ? Response.json(timetable)
    : new Response(readFileSync(join(ON_TIMETABLE, 'timetable', timetable.files[file]), 'utf8'))
}

/** `snapshot` with the trip of `key` changed by `change`. */
const withTrip = (snapshot: Snapshot, key: string, change: Partial<SnapshotTrip>): Snapshot => ({
  ...snapshot,
  trips: snapshot.trips.map((trip) => (trip.key === key ? { ...trip, ...change } : trip)),
})

/**
 * `snapshot` with the trip of `key` Estimated from a SIRI-ET update of `delay` seconds, and the
 * feed's last message at its fetch.
 */
const updatedBy = (snapshot: Snapshot, key: string, delay?: number): Snapshot => ({
  ...withTrip(snapshot, key, {
    state: 'estimated',
    hadRealtime: true,
    updated: snapshot.fetched,
    ...(delay === undefined ? {} : { delay }),
  }),
  updates: { ...snapshot.updates, kind: 'recording', lastMessage: snapshot.fetched, fresh: true },
})

/**
 * Opens the detail of `key` in `lang` on `snapshot`, with the server's clock `seconds` after the
 * snapshot's fetch.
 */
function openTrip(lang: Lang, key: string, snapshot = minute2, seconds = 0) {
  vi.setSystemTime(snapshot.fetched + seconds * 1000)
  liveSnapshot.update({ snapshot, clockOffset: 0 })
  window.history.replaceState(null, '', `/${lang}?trip=${key}`)
  return render(
    <Providers lang={lang} dictionary={lang === 'da' ? da : en}>
      <MapScreen />
    </Providers>,
  )
}

/** The open panel, once its answer has landed and the timetable has loaded. */
async function panel(name: string | RegExp, words: string | RegExp) {
  const found = await screen.findByRole('dialog', { name })
  await within(found).findAllByText(words)
  return found
}

/** The value of the fact named `label`. */
const fact = (within_: HTMLElement, label: string) =>
  within(within_).getByText(label, { selector: 'dt' }).nextElementSibling as HTMLElement

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  answers = new Map(
    [A_ESTIMATED, BUS_ESTIMATED, M1, BUS_WAITING].map((key) => [key, saved(key)] as const),
  )
  vi.stubGlobal('fetch', routes)
})

afterEach(() => {
  act(() => vehicleSpotlight.clear())
  act(() => openPanel(undefined))
  liveSnapshot.update({ snapshot: undefined })
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe("a vehicle's detail", () => {
  it('lists its stops with the timetabled times, the expected ones and the delay', async () => {
    answers.set(A_ESTIMATED, delayedBy(saved(A_ESTIMATED), 240))
    openTrip('en', A_ESTIMATED, updatedBy(minute2, A_ESTIMATED, 240))
    const trip = await panel(
      /to Hillerød St\./,
      'Estimated from passed stops and the timetable, delay +4 min; not GPS',
    )
    expect(within(trip).getByRole('heading')).toHaveTextContent('A')
    expect(trip).toHaveTextContent('S-tog')
    expect(fact(trip, 'Delay')).toHaveTextContent('+4 min')
    const stops = within(trip).getByRole('list', { name: 'Stops' })
    const items = within(stops).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Hundige St.')
    expect(items[0]).toHaveTextContent('07:07')
    expect(items[0]).toHaveTextContent('~07:11')
    expect(items[0]).toHaveTextContent('+4')
  })

  it('says an estimate from the timetable gives its delay', async () => {
    answers.set(BUS_ESTIMATED, delayedBy(saved(BUS_ESTIMATED), 180))
    openTrip('en', BUS_ESTIMATED, updatedBy(minute2, BUS_ESTIMATED, 180))
    const trip = await panel(
      /to Husum Torv/,
      'Estimated from passed stops and the timetable, delay +3 min; not GPS',
    )
    expect(trip).toHaveTextContent('Estimated')
    expect(trip).toHaveTextContent('Bus')
    expect(fact(trip, 'Delay')).toHaveTextContent('+3 min')
  })

  it('runs on its delay past the call after its passed one, naming the stop it reaches next', async () => {
    // Bus 5C, 2 min late by its update, at Ørestads Boulevard (call 8, 3,161 m) at 07:21, which it
    // passed: its calls are its timetable's of 07:20, two minutes on. Its delay has it leave
    // Klaksvigsgade (call 9) at 07:23, though no message records it there, so at 07:25:50 it is
    // at Otto Mønsteds Plads (call 10), its Next stop.
    const onTimetable = minute('0001.json').trips.find((each) => each.key === BUS_ESTIMATED)!
    const passed = withTrip(updatedBy(minute2, BUS_ESTIMATED, 120), BUS_ESTIMATED, {
      passed: 8,
      progress: 3161,
      next: onTimetable.next.map((call) => ({ ...call, time: call.time + 120_000 })),
    })
    answers.set(BUS_ESTIMATED, delayedBy(saved(BUS_ESTIMATED), 120))
    openTrip('en', BUS_ESTIMATED, passed, 290)
    const trip = await panel(/to Husum Torv/, 'At Otto Mønsteds Plads (Rysensteensgade)')
    expect(fact(trip, 'Next stop')).toHaveTextContent('Otto Mønsteds Plads (Rysensteensgade)')
  })

  it('gives the snapshot’s delay in its estimate and its facts while its answer has none', async () => {
    // An answer made against an earlier snapshot, which gave the trip no delay yet.
    answers.set(BUS_ESTIMATED, delayedBy(saved(BUS_ESTIMATED)))
    openTrip('en', BUS_ESTIMATED, updatedBy(minute2, BUS_ESTIMATED, 180))
    const trip = await panel(
      /to Husum Torv/,
      'Estimated from passed stops and the timetable, delay +3 min; not GPS',
    )
    expect(fact(trip, 'Delay')).toHaveTextContent('+3 min')
  })

  it('says a Timetable only trip has no realtime, and where it waits to leave', async () => {
    openTrip('en', BUS_WAITING, minute6)
    const trip = await panel(
      /to Teglholmen/,
      'Placed from the timetable; no delay is known for this trip.',
    )
    expect(trip).toHaveTextContent('Waiting at Orientkaj St. (Orientkaj), departs 07:30')
    expect(fact(trip, 'Delay')).toHaveTextContent('—')
    expect(fact(trip, 'Next stop')).toHaveTextContent('Orientkaj St. (Orientkaj)')
    // No position: the source line names the timetable alone.
    expect(trip).toHaveTextContent('Timetable · placed 07:21:00')
    expect(trip).not.toHaveTextContent('Rejseplanen')
  })
  it('says a Metro trip runs to an interval, and lists its stops without times', async () => {
    openTrip('en', M1)
    const trip = await panel(/to Vestamager St\./, 'Every 4 min')
    expect(trip).toHaveTextContent('Metro')
    expect(trip).toHaveTextContent('Runs to an interval')
    expect(fact(trip, 'Delay')).toHaveTextContent('Runs to an interval')
    const stops = within(trip).getByRole('list', { name: 'Stops' })
    expect(within(stops).getAllByRole('listitem')[0]).toHaveTextContent('Vanløse St.')
    expect(stops).not.toHaveTextContent(/\d\d:\d\d/)
  })

  it('lists a Metro trip’s times once its line has realtime, as its stops’ departures do', async () => {
    // The answer says the line left the interval rule: another M1 trip carried realtime.
    const { runsToInterval: _rule, interval: _interval, ...timed } = saved(M1)
    answers.set(M1, timed)
    openTrip('en', M1)
    const trip = await panel(/to Vestamager St\./, /Vanløse St\./)
    expect(trip).not.toHaveTextContent('Runs to an interval')
    const stops = within(trip).getByRole('list', { name: 'Stops' })
    expect(within(stops).getAllByRole('listitem')[0]).toHaveTextContent(/\d\d:\d\d/)
  })

  it('says a cancelled trip is cancelled, and keeps its stops, marked', async () => {
    answers.set(BUS_ESTIMATED, { ...saved(BUS_ESTIMATED), cancelled: true })
    openTrip('en', BUS_ESTIMATED, withTrip(minute2, BUS_ESTIMATED, { cancelled: true }))
    const trip = await panel(/to Husum Torv/, 'Cancelled')
    expect(trip).not.toHaveTextContent('Estimated')
    expect(fact(trip, 'Next stop')).toHaveTextContent('—')
    const stops = within(trip).getByRole('list', { name: 'Stops' })
    for (const item of within(stops).getAllByRole('listitem'))
      expect(item).toHaveAttribute('data-cancelled')
  })

  it('says a trip the route doesn’t know is not found, in both languages', async () => {
    const { unmount } = openTrip('en', 'bus.5C.nothing.20260616.0700')
    expect(await screen.findByRole('dialog', { name: 'Trip not found' })).toBeInTheDocument()
    unmount()
    openTrip('da', 'bus.5C.nothing.20260616.0700')
    expect(await screen.findByRole('dialog', { name: 'Turen findes ikke' })).toBeInTheDocument()
  })

  it('closes on its close button, and leaves the address', async () => {
    openTrip('en', M1)
    const trip = await panel(/to Vestamager St\./, 'Every 4 min')
    fireEvent.click(within(trip).getByRole('button', { name: 'Close' }))
    expect(window.location.search).toBe('')
  })
})

describe("a vehicle's detail with a cancelled call", () => {
  /** A Estimated from an update, 4 min late, with København Syd St. (call 7) cancelled. */
  const estimated = updatedBy(minute2, A_ESTIMATED, 240)
  const withCancelledCall = (): TripDetail => {
    const answer = delayedBy(saved(A_ESTIMATED), 240)
    return {
      ...answer,
      calls: answer.calls.map((call) => (call.index === 7 ? { ...call, cancelled: true } : call)),
    }
  }

  it('marks the cancelled call, keeping it in the list', async () => {
    answers.set(A_ESTIMATED, withCancelledCall())
    openTrip('en', A_ESTIMATED, estimated)
    const trip = await panel(/to Hillerød St\./, /Estimated from passed stops/)
    const items = within(within(trip).getByRole('list', { name: 'Stops' })).getAllByRole('listitem')
    expect(items[7]).toHaveTextContent('København Syd St.')
    expect(items[7]).toHaveTextContent('Cancelled')
    expect(items[7]).toHaveAttribute('data-cancelled')
    expect(items[6]).not.toHaveAttribute('data-cancelled')
  })

  it('says the same in Danish', async () => {
    answers.set(A_ESTIMATED, withCancelledCall())
    openTrip('da', A_ESTIMATED, estimated)
    const trip = await panel(/mod Hillerød St\./, /Beregnet ud fra passerede stop/)
    const items = within(within(trip).getByRole('list', { name: 'Stop' })).getAllByRole('listitem')
    expect(items[7]).toHaveTextContent('Aflyst')
  })
})

describe("a vehicle's detail in Danish", () => {
  it('says an estimate from the timetable gives its delay', async () => {
    answers.set(BUS_ESTIMATED, delayedBy(saved(BUS_ESTIMATED), 180))
    openTrip('da', BUS_ESTIMATED, updatedBy(minute2, BUS_ESTIMATED))
    const trip = await panel(
      /mod Husum Torv/,
      'Beregnet ud fra passerede stop og køreplanen, forsinkelse +3 min; ikke GPS',
    )
    expect(trip).toHaveTextContent('Beregnet')
    expect(fact(trip, 'Forsinkelse')).toHaveTextContent('+3 min')
  })

  it('says Timetable only, and Waiting', async () => {
    openTrip('da', BUS_WAITING, minute6)
    const trip = await panel(
      /mod Teglholmen/,
      'Placeret efter køreplanen; ingen kendt forsinkelse for denne tur.',
    )
    expect(trip).toHaveTextContent('Venter ved Orientkaj St. (Orientkaj), afgår 07:30')
  })

  it('says a Metro trip runs to an interval', async () => {
    openTrip('da', M1)
    const trip = await panel(/mod Vestamager St\./, 'Hvert 4. min')
    expect(trip).toHaveTextContent('Kører med fast interval')
  })

  it('says a cancelled trip is cancelled', async () => {
    answers.set(BUS_ESTIMATED, { ...saved(BUS_ESTIMATED), cancelled: true })
    openTrip('da', BUS_ESTIMATED, withTrip(minute2, BUS_ESTIMATED, { cancelled: true }))
    const trip = await screen.findByRole('dialog', { name: /mod Husum Torv/ })
    expect(await within(trip).findAllByText('Aflyst')).not.toHaveLength(0)
  })
})
