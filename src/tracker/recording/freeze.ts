// Saving the tracker's runs: the tracker runs over a plan's minutes on the test clock, on the
// timetable source, with SIRI-ET's updates from a recording's messages when its plan has them, and
// a test runs it again and expects what was saved (docs/testing-seams.md). The stop and trip
// answers a plan saves for screen tests are worked out from those snapshots. A recording's
// `aircraft/` folder is recorded from the feed, never frozen: the aircraft snapshots saved beside
// it are what the aircraft source makes of it, one call every 10 s from its start.
import 'server-only'
import { join } from 'node:path'
import { Effect, References } from 'effect'
import { TestClock } from 'effect/testing'
import {
  stopArrivalsFrom,
  stopDeparturesFrom,
  tripDetailFrom,
  type StopArrivals,
  type StopDepartures,
  type TripDetail,
} from '../answers.ts'
import { Aircraft } from '../aircraft/aircraft.ts'
import { aircraftLayer } from '../aircraft/runtime.ts'
import type { AircraftSnapshot } from '../aircraft/snapshot.ts'
import { RECORDED_AIRCRAFT } from '../aircraft/source.ts'
import * as Http from '../http.ts'
import { stoppedCpu } from '../report.ts'
import { trackerLayer } from '../runtime.ts'
import type { Snapshot } from '../snapshot.ts'
import type { Updates } from '../updates.ts'
import type { Timetable } from '../timetable.ts'
import { Tracker } from '../tracker.ts'
import * as RecordedHttpClient from './layer.ts'
import { readCalls, readStart } from './layer.ts'
import type { TimetablePlan } from './plans.ts'

const MINUTE = 60_000

/** What the tracker's routes served at each of a plan's minutes. */
export interface Served {
  readonly snapshots: readonly Snapshot[]
}

/** Where the aircraft snapshot of each call is saved in a recording's folder, for the screens. */
export const aircraftFile = (file: string) => join('answers', 'aircraft', file)

/**
 * The aircraft source's snapshot of each call in a recording's `aircraft/` folder, asked every
 * 10 s on the test clock from the moment its answers start at; none when it has no such folder.
 */
export const replayAircraft = (dir: string): Effect.Effect<readonly AircraftSnapshot[]> =>
  Effect.gen(function* () {
    const [calls, start] = yield* Effect.promise(() =>
      Promise.all([readCalls(RECORDED_AIRCRAFT, dir), readStart(dir, 'aircraft')]),
    )
    const count = calls.get('aircraft')?.length ?? 0
    const source = { kind: 'recording', folder: 'replayed' } as const
    const http = Http.layer(RecordedHttpClient.recordedClient(RECORDED_AIRCRAFT, calls))
    return yield* Effect.gen(function* () {
      const aircraft = yield* Aircraft
      const snapshots: AircraftSnapshot[] = []
      for (let call = 0; call < count; call++) {
        yield* TestClock.setTime(start + call * 10_000)
        snapshots.push((yield* aircraft.getSnapshot)!)
      }
      return snapshots
    }).pipe(Effect.provide(aircraftLayer({ source, http })))
  }).pipe(Effect.provide(TestClock.layer()))

/**
 * The stop, arrivals and trip answers a plan saves for screen tests, by their files' paths in its
 * folder, such as `answers/stops/27532.json`, `answers/arrivals/27532.json` and
 * `answers/trips/<key>.json`: each as its route answers
 * from the timetable and the snapshot of the plan's minute, at that snapshot's moment, with no
 * call, so saving them spends none and leaves the snapshots as they are.
 */
export function savedAnswers(
  plan: Pick<TimetablePlan, 'answers'>,
  timetable: Timetable,
  snapshots: readonly Snapshot[],
): ReadonlyMap<string, StopDepartures | StopArrivals | TripDetail | undefined> {
  const answers = new Map<string, StopDepartures | StopArrivals | TripDetail | undefined>()
  if (!plan.answers) return answers
  const snapshot = snapshots[plan.answers.minute]
  for (const stop of plan.answers.stops) {
    answers.set(
      join('answers', 'stops', `${stop}.json`),
      stopDeparturesFrom(timetable, snapshot, stop),
    )
  }
  for (const stop of plan.answers.arrivals ?? []) {
    answers.set(
      join('answers', 'arrivals', `${stop}.json`),
      stopArrivalsFrom(timetable, snapshot, stop),
    )
  }
  for (const trip of plan.answers.trips ?? []) {
    answers.set(
      join('answers', 'trips', `${trip}.json`),
      tripDetailFrom(timetable, snapshot, trip, snapshot.fetched),
    )
  }
  return answers
}

/** The tracker's snapshot at the start of each of a plan's minutes. */
const play = (
  plan: Pick<TimetablePlan, 'start' | 'minutes'>,
): Effect.Effect<Served, never, Tracker> =>
  Effect.gen(function* () {
    const tracker = yield* Tracker
    const snapshots: Snapshot[] = []
    for (let minute = 0; minute < plan.minutes; minute++) {
      yield* TestClock.setTime(plan.start + minute * MINUTE)
      snapshots.push(yield* tracker.getSnapshot)
    }
    return { snapshots }
  }).pipe(
    // Each run's report line is noise here; warnings still show.
    Effect.provideService(References.MinimumLogLevel, 'Warn'),
  )

/**
 * Runs the tracker over the timetable source's plan, with updates when given: no call to keep or
 * replay, so freezing it and checking it again are the same run.
 */
export const onTimetable = (
  plan: TimetablePlan,
  timetable: Timetable,
  updates?: Updates,
): Effect.Effect<Served> =>
  play(plan).pipe(
    Effect.provide(trackerLayer({ timetable, updates, cpu: stoppedCpu })),
    Effect.provide(TestClock.layer()),
  )

/**
 * Runs the tracker over a plan of `UPDATES_PLANS` on the timetable source, with updates from the
 * SIRI-ET recording in its own folder, at that recording's clock.
 */
export const withUpdates = (plan: TimetablePlan, timetable: Timetable): Effect.Effect<Served> =>
  onTimetable(plan, timetable, { kind: 'recording', folder: plan.name })
