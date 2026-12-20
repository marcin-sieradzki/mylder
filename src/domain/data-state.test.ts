import { describe, expect, it } from 'vitest'
import {
  dataState,
  feedFresh,
  noSignalSince,
  updatesContext,
  type DataStateContext,
  type TripRealtime,
} from './data-state'

const now = Date.UTC(2026, 9, 26, 7, 30)
const s = (seconds: number) => now - seconds * 1000
const min = (minutes: number) => s(minutes * 60)

/** A snapshot with SIRI-ET's feed fresh: its last message 30 s ago. */
const fresh: DataStateContext = { now, updates: { lastMessage: s(30) } }

const never: TripRealtime = { hadRealtime: false }

describe('dataState', () => {
  it.each<[string, TripRealtime, Partial<DataStateContext>, string]>([
    ['with no realtime today', never, {}, 'timetable-only'],
    ['with no realtime today, with updates off', never, { updates: undefined }, 'timetable-only'],
    ['updated 2 min ago', { updated: min(2), hadRealtime: true }, {}, 'estimated'],
    ['updated 20 min ago', { updated: min(20), hadRealtime: true }, {}, 'estimated'],
  ])('a trip %s is %s', (_, trip, context, state) => {
    expect(dataState(trip, { ...fresh, ...context })).toBe(state)
  })

  it('makes no trip Live or Ageing, however fresh its update', () => {
    // A vehicle's own report was the only way to either (ADR 0020).
    const states = [now, s(20), min(4), min(30)].map((updated) =>
      dataState({ updated, hadRealtime: true }, fresh),
    )
    expect(new Set(states)).toEqual(new Set(['estimated']))
  })

  it('gives a Metro trip, which has no realtime, Timetable only', () => {
    expect(dataState(never, fresh)).toBe('timetable-only')
  })
})

describe('dataState with SIRI-ET’s update feed on', () => {
  // The feed is fresh while the last message the tracker has read is under 5 min old; a trip's own
  // update may be older, since SIRI-ET sends one only when something changes.
  const feed = (lastMessage?: number): DataStateContext => ({
    ...fresh,
    updates: lastMessage === undefined ? {} : { lastMessage },
  })

  it.each<[string, TripRealtime, DataStateContext, string]>([
    [
      'updated 20 min ago, with the feed’s last message 30 s ago',
      { updated: min(20), hadRealtime: true },
      feed(s(30)),
      'estimated',
    ],
    [
      'updated 2 min ago, with the feed’s last message 4 min 59 s ago',
      { updated: min(2), hadRealtime: true },
      feed(s(299)),
      'estimated',
    ],
    [
      'updated 2 min ago, with the feed’s last message 5 min ago',
      { updated: min(2), hadRealtime: true },
      feed(min(5)),
      'no-signal',
    ],
    [
      'updated earlier today, with the table gone from the store',
      { updated: min(20), hadRealtime: true },
      feed(),
      'no-signal',
    ],
    ['with no update today, with the feed fresh', never, feed(s(30)), 'timetable-only'],
    ['with no update today, with the table gone', never, feed(), 'timetable-only'],
  ])('a trip %s', (_, trip, context, state) => {
    expect(dataState(trip, context)).toBe(state)
  })

  it('ages the feed by the clock in a browser, whatever its snapshot’s age', () => {
    const context = feed(min(4))
    expect(dataState({ updated: min(10), hadRealtime: true }, context)).toBe('estimated')
    expect(
      dataState({ updated: min(10), hadRealtime: true }, { ...context, now: now + 60_000 }),
    ).toBe('no-signal')
  })
})

describe('a quiet SIRI-ET feed', () => {
  // The feed goes quiet when no message has come for 5 min: every trip that had an update turns
  // No signal from the last message's time, and a trip without one stays Timetable only.
  const lastMessage = min(5)
  const quiet: DataStateContext = { ...fresh, updates: { lastMessage } }
  const updated: TripRealtime = { updated: min(20), hadRealtime: true }

  it.each<[string, number, string, string]>([
    ['a trip with an update, 1 ms before', 4 * 60_000 + 59_999, 'updated', 'estimated'],
    ['a trip with an update, at 5 min', 5 * 60_000, 'updated', 'no-signal'],
    ['a trip with an update, at 30 min', 30 * 60_000, 'updated', 'no-signal'],
    ['a trip without one, at 5 min', 5 * 60_000, 'never', 'timetable-only'],
  ])('makes %s after the last message', (_, after, which, state) => {
    const trip = which === 'updated' ? updated : never
    expect(dataState(trip, { ...quiet, now: lastMessage + after })).toBe(state)
  })

  it('dates a No signal trip from the feed’s last message, not its own older update', () => {
    expect(noSignalSince(updated, quiet.updates)).toBe(lastMessage)
    // With no message ever read, from its own update.
    expect(noSignalSince(updated, {})).toBe(min(20))
    // While updates are off, its own update dates it.
    expect(noSignalSince(updated, undefined)).toBe(min(20))
    // A trip with no update has no time to give.
    expect(noSignalSince(never, quiet.updates)).toBeUndefined()
  })
})

describe('SIRI-ET’s update feed in the context', () => {
  it('leaves the context alone while updates are off, since no trip then has an update', () => {
    expect(updatesContext({ kind: 'off' })).toEqual({})
    expect(updatesContext({ kind: 'off', lastMessage: min(1) })).toEqual({})
  })

  it('gives the table’s last message while updates are on, and none with no table', () => {
    expect(updatesContext({ kind: 'siri', lastMessage: min(1) })).toEqual({
      updates: { lastMessage: min(1) },
    })
    expect(updatesContext({ kind: 'recording' })).toEqual({ updates: {} })
  })

  it('calls the feed fresh while its last message is under 5 min old', () => {
    expect(feedFresh(s(299), now)).toBe(true)
    expect(feedFresh(min(5), now)).toBe(false)
    expect(feedFresh(undefined, now)).toBe(false)
  })
})
