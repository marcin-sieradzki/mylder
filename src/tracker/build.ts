// Building the snapshot's trips: every trip the timetable puts on the map at a moment, with
// SIRI-ET's updates and what earlier runs kept of it, each placed on its path from its times and
// given its data state by the domain rules (docs/data-states.md). Plain functions over the
// timetable; the run in `tracker.ts` supplies the moment, the updates, the history and the feed.
import 'server-only'
import { dataState, type DataStateContext } from '../domain/data-state.ts'
import { expectedTrip, type DelayStep } from '../domain/expected-trip.ts'
import {
  ENDED_STANDS_FOR,
  notBehind,
  pointAt,
  progressAt,
  timelineOf,
  tripPhase,
  type TripPhase,
} from '../domain/trip-motion.ts'
import type { SnapshotTrip } from './snapshot.ts'
import type { Timetable } from './timetable.ts'
import type { TripUpdate } from './updates.ts'

const onMap = (phase: TripPhase) => phase === 'waiting' || phase === 'underway'

/** How many of its next calls a trip carries in the snapshot. */
export const NEXT_CALLS = 3

/**
 * What the tracker remembers between runs of a trip an update has carried this service day
 * (docs/live-data.md, "What the store is"). A trip's key names its service day. Kept until the
 * trip has arrived on its expected times, and for as long after as it counts as standing at its
 * last stop (`standing.ts`), which reads its delay.
 */
export interface TripHistory {
  /** Its last known delay, in seconds, which it keeps for the rest of its day. */
  readonly delay?: number
  /** When its latest update from SIRI-ET's feed was received. */
  readonly updated?: number
  /**
   * Its latest SIRI-ET update's delays, where each changes, so it keeps moving on them once the
   * table no longer brings it, as a No signal trip does when the feed goes quiet.
   */
  readonly steps?: readonly DelayStep[]
  /**
   * Whether its latest SIRI-ET update cancelled it whole, and the calls it cancelled, kept the
   * same way, so a run without the table never draws it again or unmarks its departures.
   */
  readonly cancelled?: true
  readonly cancelledCalls?: readonly number[]
}

/** Each trip's history, by trip key. */
export type History = Readonly<Record<string, TripHistory>>

export interface BuildInput {
  readonly timetable: Timetable
  readonly now: number
  readonly history?: History
  /** By trip key, the updates SIRI-ET's table gives the trips it joins (./updates.ts). */
  readonly updates?: ReadonlyMap<string, TripUpdate>
  /** SIRI-ET's feed, as the data-state rule reads it (`updatesContext`). */
  readonly context: Omit<DataStateContext, 'now'>
}

export interface Built {
  readonly trips: SnapshotTrip[]
  /** The history to keep for the next run. */
  readonly history: History
}

/**
 * The snapshot's trips: every trip the timetable puts on the map at the moment, with SIRI-ET's
 * updates and what earlier runs kept of them.
 */
export function buildTrips({
  timetable,
  now,
  history = {},
  updates = new Map(),
  context,
}: BuildInput): Built {
  const ctx: DataStateContext = { ...context, now }
  const { platforms } = timetable.stops
  const trips: SnapshotTrip[] = []
  const kept: Record<string, TripHistory> = {}
  for (const day of timetable.serviceDaysAt(now)) {
    for (const trip of timetable.tripsOn(day)) {
      const before = history[trip.key] as TripHistory | undefined
      const update = updates.get(trip.key)
      if (!before && !update && !onMap(tripPhase(trip.calls, now))) continue
      const path = timetable.pathOf(trip.pattern)
      // SIRI-ET's steps: this run's update's, or else the last one's, kept while the table no
      // longer brings it, as are its cancellations.
      const steps = update ? update.steps : before?.steps
      const cancelled = update ? update.cancelled : before?.cancelled === true
      const cancelledCalls = update ? update.cancelledCalls : (before?.cancelledCalls ?? [])
      const calls = trip.calls
      const known = { steps, delay: before?.delay, cancelled, cancelledCalls }
      const expected = expectedTrip(calls, known)
      const delay = expected.latestDelay
      const timed = expected.times
      const carried = {
        ...(steps?.length ? { steps } : {}),
        ...(cancelled ? { cancelled: true as const } : {}),
        ...(cancelledCalls.length ? { cancelledCalls } : {}),
      }
      // A trip that has arrived on its expected times is done with; its delay, steps and cancellations are kept while it stands at its last stop.
      const phase = tripPhase(timed, now)
      if (phase === 'finished') {
        const standing = now < timed[timed.length - 1].arrival + ENDED_STANDS_FOR
        if (standing && delay !== undefined) kept[trip.key] = { ...before, delay, ...carried }
        continue
      }
      const timeline = timelineOf(timed, path)
      const atFirstStop = now < timed[0].departure
      const updated = update?.received ?? before?.updated
      const remembered: TripHistory = {
        ...(updated === undefined ? {} : { updated }),
        ...(delay === undefined ? {} : { delay }),
        ...carried,
      }
      const hadRealtime = updated !== undefined
      if (before || update) kept[trip.key] = remembered
      // More than 5 min before it leaves on its expected times, a trip is remembered, not drawn.
      if (phase === 'upcoming') continue
      const fields = { ...(updated === undefined ? {} : { updated }), hadRealtime }
      const state = dataState(fields, ctx)
      // An Estimated trip is never drawn behind the passed call its fresh update gives, and runs on
      // its times past it; one with a passed call has left its first stop, whatever its times say
      // (docs/data-states.md, "Where a trip is drawn").
      const passed = state === 'estimated' ? update?.passed : undefined
      const placed = passed === undefined ? expected : expectedTrip(calls, { ...known, passed })
      const waiting = atFirstStop && passed === undefined
      const progress = waiting ? 0 : notBehind(progressAt(timeline, now, path.length), path, passed)
      // The calls ahead its dot moves through, and the Delay a rider is given: at its next call,
      // the first of them it serves, timed as its panel and its stops' rows time it (#215).
      const next = placed
        .ahead(now)
        .slice(0, NEXT_CALLS)
        .map(({ index, time, arrival }) => ({
          index,
          stop: platforms[trip.calls[index].platform].id,
          ...(arrival === undefined ? {} : { arrival }),
          time,
        }))
      const delayAtNext = placed.delayAtNext(now)
      trips.push({
        key: trip.key,
        line: trip.line.name,
        mode: trip.line.mode,
        pattern: trip.pattern,
        headsign: trip.headsign,
        state,
        ...fields,
        ...(delayAtNext === undefined ? {} : { delay: delayAtNext }),
        position: pointAt(path, progress) as [number, number],
        progress: Math.round(progress),
        next,
        ...(waiting ? { waiting: true as const } : {}),
        ...(cancelled ? { cancelled: true as const } : {}),
        ...(cancelledCalls.length ? { cancelledCalls } : {}),
        ...(steps?.length ? { steps } : {}),
        ...(passed === undefined ? {} : { passed }),
      })
    }
  }
  return { trips, history: kept }
}
