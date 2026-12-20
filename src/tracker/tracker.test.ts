import { describe, expect, it } from '@effect/vitest'
import { Effect, Fiber, Layer, Logger } from 'effect'
import { TestClock } from 'effect/testing'
import { expectedUnderway } from './build'
import { EMPTY_ANSWER_MIN_UNDERWAY } from './health'
import * as Http from './http'
import { trackerLayer } from './runtime'
import { simulatedClient } from './simulation/layer'
import type { Snapshot } from './snapshot'
import { readSource } from './source'
import { fixtureTimetable } from './testing'
import { memoryStore, Store } from './store'
import type { Timetable } from './timetable'
import { Tracker, type PositionMode } from './tracker'

// 07:20 in Copenhagen on Tuesday 2026-06-16, when the fixture has trips underway and the RE
// stands Waiting at København H.
const MOMENT = Date.UTC(2026, 5, 16, 5, 20, 30)

const timetable = await fixtureTimetable()
const simulated = readSource('simulated')

const tracker = (
  positionMode: PositionMode = 'CALC_REPORT',
  http?: Layer.Layer<Http.HttpClient.HttpClient>,
) => trackerLayer({ timetable, source: simulated, positionMode, ...(http ? { http } : {}) })

const snapshot = Effect.gen(function* () {
  return yield* (yield* Tracker).getSnapshot
})

/** The simulated Rejseplanen, with one more journey on a line the timetable doesn't have. */
const withStranger = Http.layer(
  Http.client((request) =>
    Effect.gen(function* () {
      const response = yield* simulatedClient({ timetable }).execute(request)
      const answer = (yield* response.json) as { Journey?: unknown[] }
      const stranger = {
        JourneyDetailRef: { ref: '2|#VN#1#ZI#99#DA#160626#FR#1#FT#720#TO#2#TT#800#ZE#XX#' },
        lat: 55.68,
        lon: 12.57,
      }
      return Http.json(request, 200, { ...answer, Journey: [...(answer.Journey ?? []), stranger] })
    }).pipe(Effect.orDie),
  ),
)

/** The simulated Rejseplanen for the first `good` position calls, then 503 for every one after. */
const failingAfter = (good: number) => {
  let calls = 0
  const simulation = simulatedClient({ timetable })
  return Http.layer(
    Http.client((request, url) =>
      !url.pathname.endsWith('journeyPos') || calls++ < good
        ? simulation.execute(request).pipe(Effect.orDie)
        : Effect.succeed(Http.json(request, 503, {})),
    ),
  )
}

/**
 * The fixture with a second platform beside each one, as a stop with platforms either side of
 * the road has, since no fixture trip starts at a stop with two.
 */
const twin = (id: string) => `99${id}`
const twinned: Timetable = {
  ...timetable,
  stops: {
    ...timetable.stops,
    platforms: [
      ...timetable.stops.platforms,
      ...timetable.stops.platforms.map((platform) => ({ ...platform, id: twin(platform.id) })),
    ],
    stopForPlatform: (id) =>
      timetable.stops.stopForPlatform(id.startsWith('99') ? id.slice(2) : id),
  },
}

/** The simulation, with each reference naming its first platform's twin. */
let moved = 0
const twinPlatforms = Http.layer(
  Http.client((request) =>
    Effect.gen(function* () {
      const response = yield* simulatedClient({ timetable }).execute(request)
      const text = yield* response.text
      const rewritten = text.replace(/#FR#(\d+)#/g, (_, id: string) => {
        moved++
        return `#FR#${twin(id)}#`
      })
      return Http.json(request, 200, JSON.parse(rewritten))
    }).pipe(Effect.orDie),
  ),
)

/** An answer with no trips in it. */
const empty = Http.layer(Http.client((request) => Effect.succeed(Http.json(request, 200, {}))))

/** The fixture with each trip running ten times over, so the morning expects plenty underway. */
const busy: Timetable = {
  ...timetable,
  tripsOn: (day) =>
    timetable
      .tripsOn(day)
      .flatMap((trip) =>
        Array.from({ length: 10 }, (_, copy) => ({ ...trip, key: `${trip.key}.${copy}` })),
      ),
}

/** A key no answer or log line may carry. */
const KEY = 'test-key-1234'

/** An answer the schema rejects, echoing the request's query the way a broken gateway might. */
const rejected = Http.layer(
  Http.client((request) => Effect.succeed(Http.json(request, 200, { Journey: `accessId=${KEY}` }))),
)

const calls = (s: Snapshot) => s.budget.calls

/** The snapshot `count` minutes on, asking for one every minute as a watching browser does. */
const minutesLater = (count: number) =>
  Effect.gen(function* () {
    let latest: Snapshot | undefined
    for (let i = 0; i < count; i++) {
      yield* TestClock.adjust('60 seconds')
      latest = yield* snapshot
    }
    return latest!
  })

describe('the tracker', () => {
  it.effect('makes one call for two requests 10 s apart, and a second in the next minute', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const first = yield* snapshot
      // Its positions, and the run's first disruption list.
      expect(calls(first)).toBe(2)
      yield* TestClock.adjust('10 seconds')
      const second = yield* snapshot
      expect(second).toEqual(first)
      yield* TestClock.adjust('50 seconds')
      const third = yield* snapshot
      expect(calls(third)).toBe(3)
      expect(third.fetched).toBe(MOMENT + 60_000)
    }).pipe(Effect.provide(tracker())),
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
      expect(calls(late)).toBe(2)
    }).pipe(
      Effect.provide(
        trackerLayer({
          timetable,
          source: simulated,
          positionMode: 'CALC_REPORT',
          store: Layer.effect(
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
          ),
        }),
      ),
    ),
  )

  it.effect('names its source, position mode, timetable and when the next one is due', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const s = yield* snapshot
      expect(s).toMatchObject({
        fetched: MOMENT,
        nextDue: MOMENT + 60_000,
        pollInterval: 60,
        serviceDay: '2026-06-16',
        timetableVersion: timetable.manifest.version,
        positionMode: 'CALC_REPORT',
        api: { status: 'ok', since: MOMENT },
        store: 'ok',
        source: { kind: 'simulated', name: 'weekday' },
      })
    }).pipe(Effect.provide(tracker())),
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
      // An answer's journey names its trip and places nothing: with no update, every trip is
      // Timetable only, placed from its timetable, the ones the answer carried too.
      const named = trips.filter((trip) => trip.journey !== undefined)
      expect(named.length).toBeGreaterThan(0)
      expect(trips.every((trip) => trip.state === 'timetable-only' && !trip.hadRealtime)).toBe(true)
      expect(trips.every((trip) => trip.delay === undefined)).toBe(true)
    }).pipe(Effect.provide(tracker())),
  )

  it.effect('stands a trip Waiting at its first stop before it leaves', () =>
    Effect.gen(function* () {
      // The RE leaves København H at 07:17; at 07:14 it is Waiting there.
      yield* TestClock.setTime(MOMENT - 6.5 * 60_000)
      const { trips } = yield* snapshot
      const re = trips.find((trip) => trip.line === 'RE' && trip.waiting)
      expect(re).toBeDefined()
      expect(re?.progress).toBe(0)
    }).pipe(Effect.provide(tracker())),
  )

  it.effect(
    'makes no trip Live or Ageing from REPORT_ONLY positions, and draws none from them',
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(MOMENT)
        const reporting = yield* snapshot
        const computed = yield* Effect.provide(snapshot, tracker('CALC_REPORT'))
        expect(reporting.trips.some((trip) => trip.journey !== undefined)).toBe(true)
        // The same trips, states and places as an answer of computed positions gives.
        const placed = (s: Snapshot) =>
          s.trips.map(({ key, state, progress }) => ({ key, state, progress }))
        expect(placed(reporting)).toEqual(placed(computed))
        expect(new Set(reporting.trips.map((trip) => trip.state))).toEqual(
          new Set(['timetable-only']),
        )
      }).pipe(Effect.provide(tracker('REPORT_ONLY'))),
  )

  it.effect('alternates the modes by minute and says which this answer used', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const first = yield* snapshot
      yield* TestClock.adjust('60 seconds')
      const second = yield* snapshot
      expect(first.positionMode).toBe('alternating')
      expect(new Set([first.answerMode, second.answerMode])).toEqual(
        new Set(['REPORT_ONLY', 'CALC_REPORT']),
      )
    }).pipe(Effect.provide(tracker('alternating'))),
  )

  it.effect('counts a journey no trip fits, and doesn’t draw it', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const s = yield* snapshot
      expect(s.status.unmatched).toBe(1)
      expect(s.trips.some((trip) => trip.line === 'XX')).toBe(false)
    }).pipe(Effect.provide(tracker('CALC_REPORT', withStranger))),
  )

  it.effect('remembers when an answer last carried each mode, through failed minutes', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const first = yield* snapshot
      const carried = new Set(first.trips.filter((trip) => trip.journey).map((trip) => trip.mode))
      expect(carried.size).toBeGreaterThan(0)
      expect(Object.keys(first.lastSeen).sort()).toEqual([...carried].sort())
      expect(Object.values(first.lastSeen).every((at) => at === MOMENT)).toBe(true)
      // Every later call fails: each mode keeps the moment it was last carried.
      for (let minute = 1; minute <= 6; minute++) {
        yield* TestClock.adjust('60 seconds')
        expect((yield* snapshot).lastSeen).toEqual(first.lastSeen)
      }
    }).pipe(Effect.provide(tracker('CALC_REPORT', failingAfter(1)))),
  )

  it.effect('lets a failed answer change no trip’s state, and keeps every trip moving', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const good = yield* snapshot
      const failed = yield* minutesLater(1)
      expect(failed.api).toEqual({ status: 'error', since: MOMENT + 60_000, kind: 'status' })
      expect(failed.status.calls).toEqual([
        { service: 'journeyPos', outcome: 'status', attempts: 2, ms: 0, status: 503 },
      ])
      // Every attempt is counted: the first run's two calls, then a 503 tried twice.
      expect(calls(failed)).toBe(4)
      const before = new Map(good.trips.map((trip) => [trip.key, trip]))
      const kept = failed.trips.filter((trip) => before.has(trip.key))
      expect(kept.length).toBeGreaterThan(0)
      for (const trip of kept) {
        expect(trip.state).toBe(before.get(trip.key)!.state)
        expect(trip.progress).toBeGreaterThanOrEqual(before.get(trip.key)!.progress)
      }
    }).pipe(Effect.provide(tracker('REPORT_ONLY', failingAfter(1)))),
  )

  it.effect('counts an answer with no trips as empty when the timetable expects plenty', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const t = yield* Tracker
      const s = yield* t.getSnapshot
      expect(s.api).toEqual({ status: 'empty', since: MOMENT })
      expect(s.status.calls[0].outcome).toBe('empty')
    }).pipe(Effect.provide(trackerLayer({ timetable: busy, source: simulated, http: empty }))),
  )

  it.effect(
    'counts an answer with no trips as ok when the timetable expects few, as at night',
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(MOMENT)
        expect(expectedUnderway(timetable, MOMENT)).toBeLessThan(EMPTY_ANSWER_MIN_UNDERWAY)
        expect((yield* snapshot).api).toEqual({ status: 'ok', since: MOMENT })
      }).pipe(Effect.provide(tracker('CALC_REPORT', empty))),
  )

  it.effect('counts an answer the schema rejects as an error, and logs it without the key', () => {
    const logged: string[] = []
    return Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const s = yield* snapshot
      expect(s.api).toEqual({ status: 'error', since: MOMENT, kind: 'body' })
      expect(logged.length).toBeGreaterThan(0)
      expect(logged.join('\n')).not.toContain(KEY)
    }).pipe(
      Effect.provide(
        Layer.merge(
          trackerLayer({
            timetable,
            source: simulated,
            positionMode: 'CALC_REPORT',
            key: KEY,
            http: rejected,
          }),
          Logger.layer([Logger.make(({ message }) => void logged.push(String(message)))]),
        ),
      ),
    )
  })

  it.effect('joins a journey whose reference names another platform of its first stop', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const s = yield* snapshot
      expect(moved).toBeGreaterThan(0)
      expect(s.status.unmatched).toBe(0)
      expect(s.trips.some((trip) => trip.journey !== undefined)).toBe(true)
    }).pipe(
      Effect.provide(
        trackerLayer({
          timetable: twinned,
          source: simulated,
          positionMode: 'CALC_REPORT',
          http: twinPlatforms,
        }),
      ),
    ),
  )
})
