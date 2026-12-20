import { describe, expect, it } from '@effect/vitest'
import { Effect, References } from 'effect'
import { TestClock } from 'effect/testing'
import * as Http from './http'
import { trackerLayer } from './runtime'
import { readSource } from './source'
import { simulatedClient } from './simulation/layer'
import { fixtureTimetable } from './testing'
import { Tracker } from './tracker'
import { join } from 'node:path'
import { recordingDir } from './recording/layer'
import { stoppedCpu } from './report'
import { loadTimetable } from './timetable'

// An opened stop and an opened trip answer from the timetable and the snapshot alone
// (docs/screens.md, "Stop panel" and "Vehicle detail"), whatever the source: even on one that asks
// Rejseplanen for positions, here the simulated one, neither asks it anything. 07:20 in Copenhagen
// on Tuesday 2026-06-16.
const MOMENT = Date.UTC(2026, 5, 16, 5, 20, 30)

const timetable = await fixtureTimetable()

/** Every Rejseplanen service the tracker asked, in order. */
const asked: string[] = []

/** The simulated Rejseplanen, noting each service it is asked. */
const noting = (() => {
  const simulation = simulatedClient({ timetable })
  return Http.layer(
    Http.client((request, url) => {
      asked.push(url.pathname.split('/').at(-1)!)
      return simulation.execute(request)
    }),
  )
})()

const onTheSimulation = trackerLayer({
  timetable,
  source: readSource('simulated'),
  positionMode: 'CALC_REPORT',
  http: noting,
})

/** Nørreport and København H, where buses and S-tog leave in the next half hour. */
const STOPS = ['27532', '8600626']

describe('the stop and trip answers', () => {
  it.effect('never call Rejseplanen, on a source that asks it for positions', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(MOMENT)
      const tracker = yield* Tracker
      const { trips } = yield* tracker.getSnapshot
      const run = [...asked]
      expect(run).toContain('journeyPos')
      for (const stop of STOPS) {
        const departures = (yield* tracker.getStopDepartures(stop))!
        expect(departures.source.kind).toBe('timetable')
        expect(departures.departures.length).toBeGreaterThan(0)
        const arrivals = (yield* tracker.getStopArrivals(stop))!
        expect(arrivals.source.kind).toBe('timetable')
      }
      // Trips an answer has carried, which have a journey reference to ask about.
      const seen = trips.filter((trip) => trip.journey !== undefined && trip.mode !== 'metro')
      expect(seen.length).toBeGreaterThan(0)
      for (const trip of seen.slice(0, 5)) {
        const detail = (yield* tracker.getTripDetail(trip.key))!
        expect(detail.key).toBe(trip.key)
        expect(detail.source.kind).toBe('timetable')
      }
      expect(asked).toEqual(run)
    }).pipe(Effect.provide(onTheSimulation)),
  )
})

const siriTimetable = await loadTimetable(join(recordingDir('siri-et'), 'timetable'))

describe('an opened trip, on SIRI-ET’s delays', () => {
  // The timetable source with `MYLDER_UPDATES=recording:siri-et`, on Saturday 31 October 2026, at
  // 09:30 in Copenhagen, when the snapshot has trips late by SIRI-ET's updates.
  const onDelays = trackerLayer({
    timetable: siriTimetable,
    source: { kind: 'timetable' },
    updates: { kind: 'recording', folder: 'siri-et' },
    cpu: stoppedCpu,
  })

  it.effect('gets the snapshot’s delay, its next call expected by it', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse('2026-10-31T09:30:00+01:00'))
      const tracker = yield* Tracker
      const { trips } = yield* tracker.getSnapshot
      const late = trips.filter((trip) => trip.delay !== undefined && trip.delay > 0)
      expect(late.length).toBeGreaterThan(0)
      for (const trip of late.slice(0, 10)) {
        const answer = (yield* tracker.getTripDetail(trip.key))!
        expect(answer.source.kind).toBe('timetable')
        expect(answer.delay).toBe(trip.delay)
        const call = answer.calls[trip.next[0].index]
        expect(call.expectedDeparture! - call.departure).toBe(trip.delay! * 1000)
      }
    }).pipe(Effect.provideService(References.MinimumLogLevel, 'Warn'), Effect.provide(onDelays)),
  )
})
