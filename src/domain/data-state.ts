// The data-state rule, as docs/data-states.md gives it. The server runs it at fetch time to set each
// trip's state, and the browser runs it every frame from the same fields and the clock, so a dot
// ages by the same rule on both sides. Times are milliseconds since the epoch.

/**
 * How sure a trip's place is: worked out from its timetable and SIRI-ET's delays, from the plan
 * alone, or from delays that stopped coming. No vehicle reports its position (ADR 0020).
 */
export type DataState = 'estimated' | 'timetable-only' | 'no-signal'

/** What realtime a trip has had this service day: the fields the snapshot carries for it. */
export interface TripRealtime {
  /**
   * When an update (a SIRI-ET journey) last gave the trip an expected time, a platform or a
   * cancellation.
   */
  readonly updated?: number
  /** Whether any update this service day has carried the trip. */
  readonly hadRealtime: boolean
}

/** The snapshot's side of the rule: the moment to decide at, and SIRI-ET's feed. */
export interface DataStateContext {
  /** The moment to decide at. */
  readonly now: number
  /**
   * SIRI-ET's update feed, when updates are on: when the last message the tracker has read was
   * received, kept through runs without the table, or nothing before any has come. Whether the
   * feed is fresh decides whether an update keeps a trip Estimated (`updatesContext`).
   */
  readonly updates?: { readonly lastMessage?: number }
}

/** SIRI-ET's update feed is fresh while its last message is younger than this. */
export const UPDATES_FRESH = 5 * 60_000

/** Whether SIRI-ET's update feed is fresh at `now`: its last message under 5 min old. */
export function feedFresh(lastMessage: number | undefined, now: number): boolean {
  return lastMessage !== undefined && now - lastMessage < UPDATES_FRESH
}

/**
 * The feed's part of the context, from the snapshot's `updates` (or the run's, as it builds them):
 * none while updates are off; otherwise the last message the tracker has read, if one has come.
 */
export function updatesContext(feed: {
  readonly kind: string
  readonly lastMessage?: number
}): Pick<DataStateContext, 'updates'> {
  if (feed.kind === 'off') return {}
  return { updates: feed.lastMessage === undefined ? {} : { lastMessage: feed.lastMessage } }
}

/**
 * Whether an update is still current: while SIRI-ET's feed is fresh, its last message under 5 min
 * old. Silence is not judged per trip, since SIRI-ET sends a trip's update only when something
 * changes.
 */
function updatesCurrent({ now, updates }: DataStateContext): boolean {
  return feedFresh(updates?.lastMessage, now)
}

/**
 * Since when a No signal trip has had no signal, as its label says: the last message of SIRI-ET's
 * feed while the feed is on (`updates`, the context's), since its update held until the feed went
 * quiet, and otherwise the update itself. None for a trip with no update.
 */
export function noSignalSince(
  trip: TripRealtime,
  updates: DataStateContext['updates'],
): number | undefined {
  if (trip.updated === undefined) return undefined
  return Math.max(trip.updated, updates?.lastMessage ?? -Infinity)
}

/**
 * A trip's data state at a moment: the first of the rules in docs/data-states.md that holds.
 * Every Metro trip falls to Timetable only because no update carries it (ADR 0006). A cancelled
 * trip is not drawn, so it needs no state.
 */
export function dataState(trip: TripRealtime, context: DataStateContext): DataState {
  if (trip.updated !== undefined && updatesCurrent(context)) return 'estimated'
  if (!trip.hadRealtime) return 'timetable-only'
  return 'no-signal'
}
