// Building the snapshot's trips: every trip the timetable puts on the map at a moment, with
// SIRI-ET's updates and what earlier runs kept of it, each placed on its path from its times and
// given its data state by the domain rules (docs/data-states.md). A `journeyPos` answer's
// journeys are joined to their trips for their journey and vehicle numbers alone: no position
// places a trip or sets its state (ADR 0020). Plain functions over the timetable; the run in
// `tracker.ts` supplies the moment, the answer, the history and the health.
import 'server-only'
import { dataState, type ApiHealth, type DataStateContext } from '../domain/data-state.ts'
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
import { joinJourney, type Corrections } from './join.ts'
import type { PositionJourney } from './rejseplanen/answers.ts'
import type { SnapshotTrip } from './snapshot.ts'
import type { Timetable } from './timetable.ts'
import type { TripUpdate } from './updates.ts'

const onMap = (phase: TripPhase) => phase === 'waiting' || phase === 'underway'

/** How many of its next calls a trip carries in the snapshot. */
export const NEXT_CALLS = 3

/** The position answer of the run, if a call answered. */
export interface PositionAnswer {
  readonly journeys: readonly PositionJourney[]
  /** The mode this answer was asked in. */
  readonly mode: 'REPORT_ONLY' | 'CALC_REPORT'
}

/**
 * What the tracker remembers between runs of a trip an update or an answer has carried this
 * service day (docs/live-data.md, "What the store is"). A trip's key names its service day. Kept
 * until the trip has arrived on its expected times, and for as long after as it counts as
 * standing at its last stop (`standing.ts`), which reads its delay.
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
  /** Rejseplanen's journey, `ZI@DA`. */
  readonly journey?: string
  /** The journey's whole reference, which an opened trip's `journeyDetail` call asks with. */
  readonly ref?: string
}

/** Each trip's history, by trip key. */
export type History = Readonly<Record<string, TripHistory>>

export interface BuildInput {
  readonly timetable: Timetable
  readonly now: number
  readonly answer?: PositionAnswer
  readonly history?: History
  /** The join's corrections, from the `journeyDetail` calls opened trips made. */
  readonly corrections?: Corrections
  /** By trip key, the updates SIRI-ET's table gives the trips it joins (./updates.ts). */
  readonly updates?: ReadonlyMap<string, TripUpdate>
  readonly context: Omit<DataStateContext, 'now' | 'fetched'> & { readonly health: ApiHealth }
}

export interface Built {
  readonly trips: SnapshotTrip[]
  readonly unmatched: number
  /** By mode, whether the answer carried one of its trips: the modes `lastSeenByMode` dates now. */
  readonly carried: ReadonlySet<string>
  /** The history to keep for the next run. */
  readonly history: History
}

/**
 * How many trips the timetable has underway at a moment, of the modes position answers carry:
 * every mode but the Metro (ADR 0006). An empty answer means something only when this is high.
 */
export function expectedUnderway(timetable: Timetable, now: number): number {
  let count = 0
  for (const day of timetable.serviceDaysAt(now)) {
    for (const trip of timetable.tripsOn(day)) {
      if (trip.line.mode !== 'metro' && tripPhase(trip.calls, now) === 'underway') count++
    }
  }
  return count
}

/**
 * The history with each corrected journey's entry under the trip the correction names: what an
 * earlier run saw of a journey was that trip's, whatever the first guess was.
 */
function correctedHistory(history: History, corrections: Corrections): History {
  const moved = Object.entries(history).filter(
    ([key, entry]) => entry.journey !== undefined && (corrections[entry.journey] ?? key) !== key,
  )
  if (moved.length === 0) return history
  const corrected: Record<string, TripHistory> = { ...history }
  for (const [key] of moved) delete corrected[key]
  for (const [, entry] of moved) corrected[corrections[entry.journey!]] ??= entry
  return corrected
}

/**
 * The snapshot's trips: every trip the timetable puts on the map at the moment, with SIRI-ET's
 * updates and what earlier runs kept of them, and the journey and vehicle numbers of the
 * answer's journeys joined to their trips. A journey no trip fits is counted, not drawn.
 */
export function buildTrips({
  timetable,
  now,
  answer,
  history: stored = {},
  corrections = {},
  updates = new Map(),
  context,
}: BuildInput): Built {
  const history = correctedHistory(stored, corrections)
  const joined = new Map<string, { journey: PositionJourney; id: string; ref: string }>()
  let unmatched = 0
  for (const journey of answer?.journeys ?? []) {
    const match = joinJourney(timetable, journey, joined, corrections)
    if (match) {
      const ref = journey.JourneyDetailRef.ref
      joined.set(match.trip.key, { journey, id: match.ref.journey, ref })
    } else unmatched++
  }
  const ctx: DataStateContext = { ...context, now, fetched: now }
  const { platforms } = timetable.stops
  const trips: SnapshotTrip[] = []
  const carriedModes = new Set<string>()
  const kept: Record<string, TripHistory> = {}
  for (const day of timetable.serviceDaysAt(now)) {
    for (const trip of timetable.tripsOn(day)) {
      const realtime = joined.get(trip.key)
      const before = history[trip.key] as TripHistory | undefined
      const update = updates.get(trip.key)
      if (!realtime && !before && !update && !onMap(tripPhase(trip.calls, now))) continue
      if (realtime) carriedModes.add(trip.line.mode)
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
      // A trip that has arrived on its expected times is done with, whatever an answer says; its
      // delay, steps and cancellations are kept while it stands at its last stop.
      const phase = tripPhase(timed, now)
      if (phase === 'finished') {
        const standing = now < timed[timed.length - 1].arrival + ENDED_STANDS_FOR
        if (standing && delay !== undefined) kept[trip.key] = { ...before, delay, ...carried }
        continue
      }
      const timeline = timelineOf(timed, path)
      const atFirstStop = now < timed[0].departure
      const journey = realtime?.id ?? before?.journey
      const ref = realtime?.ref ?? before?.ref
      const updated = update?.received ?? before?.updated
      const remembered: TripHistory = {
        ...(updated === undefined ? {} : { updated }),
        ...(delay === undefined ? {} : { delay }),
        ...carried,
        ...(journey ? { journey } : {}),
        ...(ref ? { ref } : {}),
      }
      // Only an update is realtime: an answer's journey names the trip, and places nothing.
      const hadRealtime = updated !== undefined
      if (realtime || before || update) kept[trip.key] = remembered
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
      const vehicleNumber = realtime?.journey.trainNumber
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
        ...(vehicleNumber ? { vehicleNumber } : {}),
        ...(journey ? { journey } : {}),
      })
    }
  }
  return { trips, unmatched, carried: carriedModes, history: kept }
}

/**
 * By mode, when a position answer last carried one of its trips: `now` for the modes this run's
 * answer `carried`, else the previous snapshot's record, keeping only moments from `since` on
 * (the start of the earliest service day still running), so night trips keep their mode's time
 * past midnight.
 */
export function lastSeenByMode(
  carried: ReadonlySet<string>,
  now: number,
  previous: Readonly<Record<string, number>> | undefined,
  since: number,
): Record<string, number> {
  const lastSeen: Record<string, number> = {}
  for (const [mode, at] of Object.entries(previous ?? {})) if (at >= since) lastSeen[mode] = at
  for (const mode of carried) lastSeen[mode] = now
  return lastSeen
}
