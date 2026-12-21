import { describe, expect, it } from '@effect/vitest'
import { Effect, Fiber, Layer } from 'effect'
import { TestClock } from 'effect/testing'
import { trackerLayer } from './runtime'
import type { Snapshot } from './snapshot'
import { fixtureTimetable } from './testing'
import { memoryStore, Store } from './store'
import { Tracker } from './tracker'

// 07:20 in Copenhagen on Tuesday 2026-06-16, when the fixture has trips underway and the RE
// stands Waiting at København H.
const MOMENT = Date.UTC(2026, 5, 16, 5, 20, 30)

const timetable = await fixtureTimetable()

const tracker = trackerLayer({ timetable })

const snapshot = Effect.gen(function* () {
  return yield* (yield* Tracker).getSnapshot
})

/** A store whose lease of the first run stalls the first request to take it past the lease. */
const stallingStore = Layer.effect(
  Store,
  Effect.gen(function* () {
    const store = yield* memoryStore()
    let stalls = 1
    return {
      ...store,
      setIfAbsent: (key, value, seconds) =>
        (key.endsWith(':lease:first') && stalls-- > 0
          ? Effect.sleep('61 seconds')
          : Effect.void
        ).pipe(Effect.andThen(store.setIfAbsent(key, value, seconds))),
    }
  }),
)

describe('the tracker', () => {
  it.effect('runs once for two requests 10 s apart, and again in the next minute', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const first = yield* snapshot
      yield* TestClock.adjust('10 seconds')
      const second = yield* snapshot
      expect(second).toEqual(first)
      yield* TestClock.adjust('50 seconds')
      const third = yield* snapshot
      expect(third.fetched).toBe(MOMENT + 60_000)
    }).pipe(Effect.provide(tracker)),
  )

  it.effect('makes no second run when a request takes the lease after the first run stored', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      // The first request stalls past the 60 s lease between reading the store and taking it.
      const stalled = yield* Effect.forkChild(snapshot)
      yield* TestClock.adjust('1 second')
      const first = yield* snapshot
      yield* TestClock.adjust('60 seconds')
      const late = yield* Fiber.join(stalled)
      expect(late).toEqual(first)
      expect(late.fetched).toBe(MOMENT + 1_000)
    }).pipe(Effect.provide(trackerLayer({ timetable, store: stallingStore }))),
  )

  it.effect('names its source and timetable, and is due again a minute on, every minute', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const first = yield* snapshot
      expect(first).toMatchObject({
        fetched: MOMENT,
        nextDue: MOMENT + 60_000,
        pollInterval: 60,
        serviceDay: '2026-06-16',
        timetableVersion: timetable.manifest.version,
        store: 'ok',
        source: { kind: 'timetable' },
        updates: { kind: 'off', fresh: false },
      })
      yield* TestClock.adjust('60 seconds')
      const second = yield* snapshot
      expect(second.pollInterval).toBe(60)
      expect(second.nextDue).toBe(MOMENT + 120_000)
    }).pipe(Effect.provide(tracker)),
  )

  it.effect('carries no field of the Rejseplanen API it no longer calls', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const s: Record<string, unknown> = yield* snapshot
      for (const field of ['positionMode', 'answerMode', 'apiTime', 'api', 'budget', 'lastSeen']) {
        expect(s).not.toHaveProperty(field)
      }
      expect(Object.keys((s as Snapshot).status).sort()).toEqual([
        'cpuMs',
        'modes',
        'states',
        'timetable',
      ])
      for (const trip of (s as Snapshot).trips) {
        expect(trip).not.toHaveProperty('journey')
        expect(trip).not.toHaveProperty('vehicleNumber')
      }
    }).pipe(Effect.provide(tracker)),
  )

  it.effect('draws every trip the timetable puts on the map, each with its fields', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const { trips } = yield* snapshot
      expect(trips.length).toBeGreaterThanOrEqual(17)
      for (const trip of trips) {
        expect(trip.key).toMatch(/\.20260616\./)
        expect(trip.line).not.toBe('')
        expect(trip.position).toHaveLength(2)
        expect(trip.progress).toBeGreaterThanOrEqual(0)
        expect(trip.progress).toBeLessThanOrEqual(timetable.pathOf(trip.pattern).length + 1)
        expect(trip.next.length).toBeLessThanOrEqual(3)
        for (const call of trip.next) expect(call.time).toBeGreaterThan(MOMENT)
      }
      // With no update, every trip is Timetable only, placed from its timetable.
      expect(trips.every((trip) => trip.state === 'timetable-only' && !trip.hadRealtime)).toBe(true)
      expect(trips.every((trip) => trip.delay === undefined)).toBe(true)
    }).pipe(Effect.provide(tracker)),
  )

  it.effect('stands a trip Waiting at its first stop before it leaves', () =>
    Effect.gen(function* () {
      // The RE leaves København H at 07:17; at 07:14 it is Waiting there.
      yield* TestClock.setTime(MOMENT - 6.5 * 60_000)
      const { trips } = yield* snapshot
      const re = trips.find((trip) => trip.line === 'RE' && trip.waiting)
      expect(re).toBeDefined()
      expect(re?.progress).toBe(0)
    }).pipe(Effect.provide(tracker)),
  )
})
