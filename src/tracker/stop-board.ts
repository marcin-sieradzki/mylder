// A stop's departures and arrivals (docs/screens.md, "Stop panel"): from the timetable plus the
// snapshot's delays and cancellations (`answers.ts`), the trips standing at its platforms worked
// out at the clock's moment from the snapshot and what the tracker remembers of each trip, with
// the disruption list's messages that name the stop. No call is made for them.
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
import { namesStop, type Disruption, type DisruptionList } from './disruptions.ts'
import type { History } from './build.ts'
import type { Timetable } from './timetable.ts'

/** The disruption list's messages that name a stop, each once, as received. */
function stopMessages(
  timetable: Timetable,
  stopId: string,
  list: DisruptionList | undefined,
): Disruption[] {
  const seen = new Set<string>()
  const messages: Disruption[] = []
  for (const disruption of list?.messages ?? []) {
    if (seen.has(disruption.message.id)) continue
    if (!namesStop(disruption.message, timetable.stops, stopId)) continue
    seen.add(disruption.message.id)
    messages.push(disruption)
  }
  return messages
}

export interface StopAnswerInput {
  readonly timetable: Timetable
  readonly snapshot: SnapshotDelays
  /** What the tracker remembers of each trip, for the trips standing at the stop. */
  readonly history: History | undefined
  readonly list: DisruptionList | undefined
}

/** A found stop's departures and the trips standing at it now, with its messages. */
export const stopAnswer = (
  { timetable, snapshot, history, list }: StopAnswerInput,
  found: FoundStop,
): Effect.Effect<StopDepartures> =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis
    const answer = departuresAt(timetable, snapshot, found, { now, history })
    return { ...answer, messages: stopMessages(timetable, found.stop.id, list) }
  })

/** A found stop's arrivals, with its messages. */
export const stopArrivalsAnswer = (
  { timetable, snapshot, list }: Omit<StopAnswerInput, 'history'>,
  found: FoundStop,
): StopArrivals => ({
  ...arrivalsAt(timetable, snapshot, found),
  messages: stopMessages(timetable, found.stop.id, list),
})
