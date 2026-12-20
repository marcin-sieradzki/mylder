// Building the snapshot's trips: every trip the timetable puts on the map at a moment, joined to
// the journeys of a `journeyPos` answer and to what earlier runs saw of it, each placed on its
// path and given its data state by the domain rules (docs/data-states.md). Plain functions over
// the timetable; the run in `tracker.ts` supplies the moment, the answer, the history and the
// health.
import 'server-only'
import {
  dataState,
  FRESH_REALTIME,
  type ApiHealth,
  type DataStateContext,
} from '../domain/data-state.ts'
import { expectedTrip, type DelayStep } from '../domain/expected-trip.ts'
import {
  ENDED_STANDS_FOR,
  heldBetween,
  pointAt,
  progressAt,
  snapToPath,
  timelineFrom,
  timelineOf,
  tripPhase,
  type Position,
  type TripPhase,
  type Call,
} from '../domain/trip-motion.ts'
import { clockMoment } from '../timetable/time.ts'
import type { PlannedTrip } from '../timetable/trips.ts'
import { joinJourney, type Corrections } from './join.ts'
import type { PositionJourney, Stop } from './rejseplanen/answers.ts'
import type { SnapshotTrip } from './snapshot.ts'
import type { Timetable } from './timetable.ts'
import type { TripUpdate } from './updates.ts'

const onMap = (phase: TripPhase) => phase === 'waiting' || phase === 'underway'

/** How many of its next calls a trip carries in the snapshot. */
export const NEXT_CALLS = 3

/** The position answer a snapshot is built from, if a call answered. */
export interface PositionAnswer {
  readonly journeys: readonly PositionJourney[]
  /** The mode this answer was asked in; only `REPORT_ONLY` positions are reports. */
  readonly mode: 'REPORT_ONLY' | 'CALC_REPORT'
}

/**
 * What the tracker remembers between runs of a trip that has had realtime this service day
 * (docs/live-data.md, "What the store is"). A trip's key names its service day, so a trip with
 * an entry had realtime today. Kept until the trip has arrived on its expected times, and for
 * as long after as it counts as standing at its last stop (`standing.ts`), which reads its delay.
 */
export interface TripHistory {
  /** The position the latest position answer of either mode gave it. */
  readonly seen?: Position
  /** The position the latest `REPORT_ONLY` answer gave it: its last report. */
  readonly reported?: Position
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
  /** The history to keep for the next run. */
  readonly history: History
}

/**
 * The trip's calls with the expected times the journey's stops give. A stop with a prognosis and
 * no realtime time keeps its plan, as Rejseplanen leaves the time out when it equals the plan.
 */
function callsWithStops(
  timetable: Timetable,
  trip: PlannedTrip,
  stops: readonly Stop[] | undefined,
): Call[] {
  const calls: Call[] = [...trip.calls]
  const { platforms } = timetable.stops
  const { timezone } = timetable.manifest
  let from = 0
  for (const stop of stops ?? []) {
    let i = stop.routeIdx ?? -1
    if (trip.calls[i] === undefined || platforms[trip.calls[i].platform].id !== stop.extId) {
      i = trip.calls.findIndex((call, j) => j >= from && platforms[call.platform].id === stop.extId)
    }
    if (i < 0) continue
    from = i + 1
    const planned = calls[i]
    const arrival =
      clockMoment(stop.rtArrDate, stop.rtArrTime, timezone) ??
      (stop.arrPrognosisType ? planned.arrival : undefined)
    const departure =
      clockMoment(stop.rtDepDate, stop.rtDepTime, timezone) ??
      (stop.depPrognosisType ? planned.departure : undefined)
    calls[i] = {
      ...planned,
      ...(arrival === undefined ? {} : { expectedArrival: arrival }),
      ...(departure === undefined ? {} : { expectedDeparture: departure }),
    }
  }
  return calls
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
 * The position to draw a trip from, by its state (docs/data-states.md, "Where a trip is drawn"):
 * Live and Ageing its last report, Estimated a fresh computed position, and otherwise none, so it
 * moves on the timetable plus its last delay.
 */
function positionToDraw(
  state: SnapshotTrip['state'],
  { seen, reported }: TripHistory,
  now: number,
): { readonly position?: Position; readonly source: SnapshotTrip['source'] } {
  if ((state === 'live' || state === 'ageing') && reported) {
    return { position: reported, source: 'reported' }
  }
  if (state === 'estimated' && seen && now - seen.time < FRESH_REALTIME) {
    return { position: seen, source: 'computed' }
  }
  return { source: 'timetable' }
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
 * The snapshot's trips: every trip the timetable puts on the map at the moment, and every
 * journey of the answer joined to its trip, with what earlier runs saw of them. A trip the
 * answer leaves out keeps its history and ages by the clock; a journey no trip fits is counted,
 * not drawn.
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
  const kept: Record<string, TripHistory> = {}
  for (const day of timetable.serviceDaysAt(now)) {
    for (const trip of timetable.tripsOn(day)) {
      const realtime = joined.get(trip.key)
      const before = history[trip.key] as TripHistory | undefined
      const update = updates.get(trip.key)
      if (!realtime && !before && !update && !onMap(tripPhase(trip.calls, now))) continue
      const path = timetable.pathOf(trip.pattern)
      // A position's stops lie over SIRI-ET's steps, where both give a time: this run's update's,
      // or else the last one's, kept while the table no longer brings it, as are its cancellations.
      const steps = update ? update.steps : before?.steps
      const cancelled = update ? update.cancelled : before?.cancelled === true
      const cancelledCalls = update ? update.cancelledCalls : (before?.cancelledCalls ?? [])
      const calls = realtime
        ? callsWithStops(timetable, trip, realtime.journey.Stops?.Stop)
        : trip.calls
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
      let position: Position | undefined
      if (realtime) {
        // Before it leaves, a trip stands at its first stop, wherever its report puts it.
        const point = [realtime.journey.lat, realtime.journey.lon] as const
        const hint = progressAt(timeline, now, path.length)
        position = { time: now, progress: atFirstStop ? 0 : snapToPath(path, point, hint) }
      }
      const reportedNow = position && answer?.mode === 'REPORT_ONLY'
      const journey = realtime?.id ?? before?.journey
      const ref = realtime?.ref ?? before?.ref
      const seen = position ?? before?.seen
      const reported = reportedNow ? position : before?.reported
      const updated = update?.received ?? before?.updated
      const remembered: TripHistory = {
        ...(seen ? { seen } : {}),
        ...(reported ? { reported } : {}),
        ...(updated === undefined ? {} : { updated }),
        ...(delay === undefined ? {} : { delay }),
        ...carried,
        ...(journey ? { journey } : {}),
        ...(ref ? { ref } : {}),
      }
      const hadRealtime = realtime !== undefined || before !== undefined || update !== undefined
      if (hadRealtime) kept[trip.key] = remembered
      // More than 5 min before it leaves on its expected times, a trip is remembered, not drawn.
      if (phase === 'upcoming') continue
      const fields = {
        ...(seen ? { seen: seen.time } : {}),
        ...(reported ? { reported: reported.time } : {}),
        ...(updated === undefined ? {} : { updated }),
        hadRealtime,
      }
      const state = dataState(fields, ctx)
      const drawn = positionToDraw(state, remembered, now)
      // An Estimated trip placed from its times stays between the passed call its fresh update
      // gives and the call after it that it waits at; one with a passed call has left its first
      // stop, whatever its times say (docs/data-states.md, "Where a trip is drawn").
      const passedCall =
        state === 'estimated' && drawn.source === 'timetable' && update?.passed !== undefined
          ? { passed: update.passed, waitsAt: update.waitsAt }
          : undefined
      const placed = passedCall ? expectedTrip(calls, { ...known, ...passedCall }) : expected
      const waiting = atFirstStop && !passedCall
      const progress = waiting
        ? 0
        : heldBetween(
            progressAt(
              drawn.position ? timelineFrom(timeline, drawn.position) : timeline,
              now,
              path.length,
            ),
            path,
            passedCall?.passed,
            passedCall?.waitsAt,
          )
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
        source: drawn.source,
        ...fields,
        ...(delayAtNext === undefined ? {} : { delay: delayAtNext }),
        position: pointAt(path, progress) as [number, number],
        progress: Math.round(progress),
        next,
        ...(waiting ? { waiting: true as const } : {}),
        ...(cancelled ? { cancelled: true as const } : {}),
        ...(cancelledCalls.length ? { cancelledCalls } : {}),
        ...(steps?.length ? { steps } : {}),
        ...(passedCall ? { passed: passedCall.passed } : {}),
        ...(passedCall?.waitsAt === undefined ? {} : { waitsAt: passedCall.waitsAt }),
        ...(vehicleNumber ? { vehicleNumber } : {}),
        ...(journey ? { journey } : {}),
      })
    }
  }
  return { trips, unmatched, history: kept }
}

/**
 * By mode, when a position answer last carried one of its trips: the latest of the previous
 * snapshot's record and the trips' own `seen`, keeping only moments from `since` on (the start of
 * the earliest service day still running), so night trips keep their mode's time past midnight.
 */
export function lastSeenByMode(
  trips: readonly SnapshotTrip[],
  previous: Readonly<Record<string, number>> | undefined,
  since: number,
): Record<string, number> {
  const lastSeen: Record<string, number> = {}
  for (const [mode, at] of Object.entries(previous ?? {})) if (at >= since) lastSeen[mode] = at
  for (const { mode, seen } of trips) {
    if (seen !== undefined && seen >= since && seen > (lastSeen[mode] ?? -Infinity)) {
      lastSeen[mode] = seen
    }
  }
  return lastSeen
}
