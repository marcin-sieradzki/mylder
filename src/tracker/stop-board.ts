// A stop's departures and arrivals (docs/screens.md, "Stop panel"): from the timetable plus the
// snapshot's delays and cancellations (`answers.ts`), the trips standing at its platforms worked
// out at the clock's moment from the snapshot and what the tracker remembers of each trip. No call
// is made for them.
import 'server-only'
import { Clock, Effect } from 'effect'
import {
  arrivalsAt,
  departuresAt,
  type FoundStop,
  type SnapshotDelays,
  type StopArrivals,
  type StopDepartures,
} from './answers.ts'
import type { History } from './build.ts'
import type { Timetable } from './timetable.ts'

export interface StopAnswerInput {
  readonly timetable: Timetable
  readonly snapshot: SnapshotDelays
  /** What the tracker remembers of each trip, for the trips standing at the stop. */
  readonly history: History | undefined
}

/** A found stop's departures and the trips standing at it now. */
export const stopAnswer = (
  { timetable, snapshot, history }: StopAnswerInput,
  found: FoundStop,
): Effect.Effect<StopDepartures> =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis
    return departuresAt(timetable, snapshot, found, { now, history })
  })

/** A found stop's arrivals. */
export const stopArrivalsAnswer = (
  { timetable, snapshot }: Omit<StopAnswerInput, 'history'>,
  found: FoundStop,
): StopArrivals => arrivalsAt(timetable, snapshot, found)
