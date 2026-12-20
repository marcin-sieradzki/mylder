import { act, render, screen } from '@testing-library/react'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '../tracker/index.ts'
import { snapshotStore, type SnapshotStore } from './live.ts'
import { dataStatesStore, statesAt, useDataStates, type DataStatesStore } from './states.ts'

const saved = (recording: string, name: string): Snapshot =>
  JSON.parse(
    readFileSync(join(process.cwd(), 'recordings', recording, 'snapshots', name), 'utf8'),
  ) as Snapshot

/** This device's clock runs 30 s behind the server's. */
const SLOW = 30_000

/** A page showing two trips' states from `store`. */
function States({ store, keys }: { store: DataStatesStore; keys: Record<string, string> }) {
  const states = useDataStates(store)
  return (
    <ul>
      {Object.entries(keys).map(([name, key]) => (
        <li key={name}>
          {name}: {states.get(key) ?? 'not drawn'}
        </li>
      ))}
    </ul>
  )
}

/** The page opened on `snapshot` `seconds` after its fetch, by the server's clock. */
function openOn(snapshot: Snapshot, keys: Record<string, string>, seconds: number): SnapshotStore {
  vi.setSystemTime(snapshot.fetched + seconds * 1000 - SLOW)
  const live = snapshotStore()
  live.update({ snapshot, clockOffset: SLOW })
  render(<States store={dataStatesStore(live)} keys={keys} />)
  return live
}

/** Moves the device's clock on to `seconds` after `snapshot`'s fetch, by the server's clock. */
const waitUntil = (snapshot: Snapshot, seconds: number) =>
  act(() => vi.advanceTimersByTime(snapshot.fetched + seconds * 1000 - SLOW - Date.now()))

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe("each vehicle's data state, by the clock", () => {
  it('agrees with the tracker at the moment each saved snapshot was fetched', () => {
    for (const recording of ['siri-et', 'timetable-source', 'timetable-ending']) {
      const dir = join(process.cwd(), 'recordings', recording, 'snapshots')
      for (const name of readdirSync(dir)) {
        const snapshot = JSON.parse(readFileSync(join(dir, name), 'utf8')) as Snapshot
        const states = statesAt(snapshot, snapshot.fetched)
        for (const trip of snapshot.trips) {
          expect(`${recording}/${name} ${trip.key}: ${states.get(trip.key)}`).toBe(
            `${recording}/${name} ${trip.key}: ${trip.state}`,
          )
        }
      }
    }
  })
})

describe('an Estimated trip, by the clock', () => {
  // The SIRI-ET recording's minute of 09:21, its last message read 6.4 s before the fetch: the
  // feed is fresh until 293.6 s after it, so bus 2A's update holds until then.
  const minute1 = saved('siri-et', '0001.json')
  const BUS_2A = 'bus.2A.643c65fb6f.20261031.0857'
  const M2 = 'metro.M2.fedff1ffcd.20261031.0857'
  const keys = { '2A': BUS_2A, M2 }

  it('turns No signal when the feed falls quiet, with no poll', () => {
    openOn(minute1, keys, 10)
    expect(screen.getByText('2A: estimated')).toBeInTheDocument()
    waitUntil(minute1, 293)
    expect(screen.getByText('2A: estimated')).toBeInTheDocument()
    waitUntil(minute1, 294)
    expect(screen.getByText('2A: no-signal')).toBeInTheDocument()
    // A trip no update has carried stays Timetable only however long the page waits.
    expect(screen.getByText('M2: timetable-only')).toBeInTheDocument()
  })

  it("ages from the server's clock, so a page opened late shows the state it has now", () => {
    openOn(minute1, keys, 300)
    expect(screen.getByText('2A: no-signal')).toBeInTheDocument()
  })

  it('gives every read between ticks what its subscribers last heard, however often it is read', () => {
    vi.setSystemTime(minute1.fetched + 293_000 - SLOW)
    const live = snapshotStore()
    live.update({ snapshot: minute1, clockOffset: SLOW })
    const store = dataStatesStore(live)
    const changes = vi.fn<() => void>()
    store.subscribe(changes)
    changes.mockClear()
    const before = store.get()
    // Read at 293.6 s, before the second's tick, as a card rendering each frame reads: 2A turns
    // No signal on the tick, for the reads and the subscribers at once.
    vi.setSystemTime(minute1.fetched + 293_600 - SLOW)
    expect(store.get()).toBe(before)
    expect(store.get().get(BUS_2A)).toBe('estimated')
    vi.advanceTimersByTime(1000)
    expect(store.get().get(BUS_2A)).toBe('no-signal')
    expect(changes).toHaveBeenCalledTimes(1)
  })

  it('starts again from each new snapshot', () => {
    const live = openOn(minute1, keys, 300)
    expect(screen.getByText('2A: no-signal')).toBeInTheDocument()
    // The minute of 09:22, fetched 60 s on, carries a fresh message; that M2 has finished.
    act(() => live.update({ snapshot: saved('siri-et', '0002.json') }))
    expect(screen.getByText('2A: estimated')).toBeInTheDocument()
    expect(screen.getByText('M2: not drawn')).toBeInTheDocument()
  })
})

describe("a reported trip's data state, by the clock", () => {
  // Rejseplanen's reported positions: the weekday recording's sixth minute reports every other
  // poll of 60 s, so a report keeps a trip Live for 240 s.
  const minute6 = saved('weekday', '0006.json')
  const keys = { A: 's-tog.A.0bc307e3eb.20260616.0707', M1: 'metro.M1.7f21f99145.20260616.0703' }

  it('agrees with the tracker at the moment each saved API snapshot was fetched', () => {
    for (const recording of ['weekday', 'cap', 'empty', 'spent', 'refused-key']) {
      const dir = join(process.cwd(), 'recordings', recording, 'snapshots')
      for (const name of readdirSync(dir)) {
        const snapshot = JSON.parse(readFileSync(join(dir, name), 'utf8')) as Snapshot
        const states = statesAt(snapshot, snapshot.fetched)
        for (const trip of snapshot.trips) {
          expect(`${recording}/${name} ${trip.key}: ${states.get(trip.key)}`).toBe(
            `${recording}/${name} ${trip.key}: ${trip.state}`,
          )
        }
      }
    }
  })

  it('turns a Live trip Ageing at the Live limit and No signal after 5 minutes, with no poll', () => {
    openOn(minute6, keys, 10)
    expect(screen.getByText('A: live')).toBeInTheDocument()
    waitUntil(minute6, 239)
    expect(screen.getByText('A: live')).toBeInTheDocument()
    waitUntil(minute6, 240)
    expect(screen.getByText('A: ageing')).toBeInTheDocument()
    waitUntil(minute6, 299)
    expect(screen.getByText('A: ageing')).toBeInTheDocument()
    waitUntil(minute6, 300)
    expect(screen.getByText('A: no-signal')).toBeInTheDocument()
    expect(screen.getByText('M1: timetable-only')).toBeInTheDocument()
  })
})
