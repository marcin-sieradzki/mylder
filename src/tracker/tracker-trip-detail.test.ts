import { describe, expect, it } from '@effect/vitest'
import { Effect, type Layer } from 'effect'
import { TestClock } from 'effect/testing'
import * as Http from './http'
import type { Service } from './rejseplanen/answers'
import { callsKey } from './rejseplanen/client'
import { keyPrefixOf, trackerLayer } from './runtime'
import { readSource } from './source'
import { simulatedClient } from './simulation/layer'
import { Store } from './store'
import { fixtureTimetable } from './testing'
import { Tracker } from './tracker'

// A trip's on-demand detail (docs/live-data.md, "The budget"): one `journeyDetail` call for the
// trip's reference when the budget allows it, cached a minute, inside the ten on-demand calls a
// minute it shares with the stops, else the timetable plus the snapshot's delay. 07:20 in
// Copenhagen on Tuesday 2026-06-16, on the simulated Rejseplanen.
const MOMENT = Date.UTC(2026, 5, 16, 5, 20, 30)

const timetable = await fixtureTimetable()
const weekday = readSource('simulated')
const prefix = keyPrefixOf(weekday)

const tracker = (http?: Layer.Layer<Http.HttpClient.HttpClient>) =>
  trackerLayer({
    timetable,
    source: weekday,
    positionMode: 'CALC_REPORT',
    ...(http ? { http } : {}),
  })

/** The month's calls of one service so far, from the store's counter. */
const callsOf = (service: Service) =>
  Effect.gen(function* () {
    const calls = yield* (yield* Store).get(callsKey(prefix, '2026-06', service))
    return typeof calls === 'number' ? calls : 0
  })

const detail = (tripKey: string) =>
  Effect.gen(function* () {
    return yield* (yield* Tracker).getTripDetail(tripKey)
  })

/** The snapshot's trips that have been in a position answer, the Metro aside. */
const seenTrips = Effect.gen(function* () {
  const { trips } = yield* (yield* Tracker).getSnapshot
  return trips.filter((trip) => trip.journey !== undefined && trip.mode !== 'metro')
})

/** The simulated Rejseplanen, with one service answering 503 to every call. */
const failing = (service: string) => {
  const simulation = simulatedClient({ timetable })
  return Http.layer(
    Http.client((request, url) =>
      url.pathname.endsWith(service)
        ? Effect.succeed(Http.json(request, 503, {}))
        : simulation.execute(request).pipe(Effect.orDie),
    ),
  )
}

/** Stops with buses or S-tog leaving in the next half hour. */
const BUSY_STOPS = ['718', '1957', '1958', '1959', '1969']

/** København H, which the simulated S-tog signal fault names, with Hellerup. */
const KOBENHAVN_H = '8600626'
const HELLERUP = '8600655'

/** The Stop a call is at, by its id. */
const stopOf = (platform: string) => timetable.stops.stopForPlatform(platform)?.id

describe('a trip’s on-demand detail', () => {
  it.effect('makes one detail call for a trip opened twice in a minute', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const [trip] = yield* seenTrips
      const first = (yield* detail(trip.key))!
      expect(first.key).toBe(trip.key)
      expect(first.source).toEqual({ kind: 'rejseplanen', at: MOMENT })
      yield* TestClock.adjust('30 seconds')
      expect((yield* detail(trip.key))?.source).toEqual({ kind: 'rejseplanen', at: MOMENT })
      expect(yield* callsOf('journeyDetail')).toBe(1)
      // A minute after the call, the next viewer gets a fresh one.
      yield* TestClock.adjust('30 seconds')
      expect((yield* detail(trip.key))?.source).toEqual({
        kind: 'rejseplanen',
        at: MOMENT + 60_000,
      })
      expect(yield* callsOf('journeyDetail')).toBe(2)
    }).pipe(Effect.provide(tracker())),
  )

  it.effect('shares the limit of ten on-demand calls a minute with the stops', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const trips = (yield* seenTrips).slice(0, 6)
      const sources = []
      for (const stop of BUSY_STOPS) {
        sources.push((yield* (yield* Tracker).getStopDepartures(stop))?.source.kind)
      }
      const answers = []
      for (const trip of trips) answers.push((yield* detail(trip.key))!)
      sources.push(...answers.map((answer) => answer.source.kind))
      expect(sources).toEqual([...Array(10).fill('rejseplanen'), 'timetable'])
      expect(yield* callsOf('journeyDetail')).toBe(5)
      // Due again when the next minute opens, 07:21, not with the snapshot.
      expect(answers[5].nextDue).toBeLessThanOrEqual(Date.UTC(2026, 5, 16, 5, 21))
      // The next minute has room again.
      yield* TestClock.adjust('60 seconds')
      expect((yield* detail(trips[5].key))?.source.kind).toBe('rejseplanen')
    }).pipe(Effect.provide(tracker())),
  )

  it.effect('answers from the timetable when the detail call fails', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const [trip] = yield* seenTrips
      const answer = (yield* detail(trip.key))!
      expect(answer.key).toBe(trip.key)
      expect(answer.source).toEqual({ kind: 'timetable' })
      expect(answer.calls.length).toBeGreaterThan(1)
      // A 503 is tried once more, and both count.
      expect(yield* callsOf('journeyDetail')).toBe(2)
    }).pipe(Effect.provide(tracker(failing('journeyDetail')))),
  )

  it.effect('makes no call for a trip no answer has carried', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const { trips } = yield* (yield* Tracker).getSnapshot
      const unseen = trips.find((trip) => trip.journey === undefined)!
      expect((yield* detail(unseen.key))?.source).toEqual({ kind: 'timetable' })
      expect(yield* callsOf('journeyDetail')).toBe(0)
    }).pipe(Effect.provide(tracker())),
  )

  it.effect('gives the trip’s own messages, each with the calls it covers', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const named = new Set([stopOf(KOBENHAVN_H), stopOf(HELLERUP)])
      // An S-tog through København H and Hellerup, which the signal fault covers.
      for (const trip of (yield* seenTrips).filter((each) => each.mode === 's-tog')) {
        const answer = (yield* detail(trip.key))!
        const at = answer.calls.flatMap((call) =>
          named.has(stopOf(call.stop)) ? [call.index] : [],
        )
        if (at.length < 2) continue
        expect(answer.source.kind).toBe('rejseplanen')
        expect(answer.messages).toEqual([
          expect.objectContaining({
            fieldsKind: 'service-notice',
            message: expect.objectContaining({
              id: 'simulated-2',
              head: 'Færre S-tog mellem København H og Hellerup',
            }),
            calls: { first: at[0], last: at.at(-1) },
          }),
        ])
        return
      }
      expect.unreachable('no S-tog on the map runs through København H and Hellerup')
    }).pipe(Effect.provide(tracker())),
  )
})
