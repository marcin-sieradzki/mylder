// The data-state rule, as docs/data-states.md gives it. The server runs it at fetch time to set each
// trip's state, and the browser runs it every frame from the same fields and the clock, so a dot
// ages by the same rule on both sides. Times are milliseconds since the epoch.

/**
 * How sure a trip's place is: worked out from its timetable and SIRI-ET's delays, from the plan
 * alone, or from delays that stopped coming. No vehicle reports its position (ADR 0020).
 */
export type DataState = 'estimated' | 'timetable-only' | 'no-signal'

/**
 * Which `journeyPos` mode the tracker calls in: reports only, computed positions mixed with
 * reports, the two on alternate polls, or no position calls at all.
 */
export type PositionMode = 'REPORT_ONLY' | 'CALC_REPORT' | 'alternating' | 'none'

/** How Rejseplanen last answered, and since when it has answered that way. */
export interface ApiHealth {
  readonly status: 'ok' | 'empty' | 'error' | 'spent'
  readonly since: number
}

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

/** The snapshot's side of the rule: its clock and how the API answered. */
export interface DataStateContext {
  /** The moment to decide at. */
  readonly now: number
  /** When the snapshot was built: the time of its answer, when the health is ok. */
  readonly fetched: number
  readonly health: ApiHealth
  /**
   * SIRI-ET's update feed, when updates are on (spec #146): when the last message the tracker has
   * read was received, kept through runs without the table, or nothing before any has come.
   * Whether the feed is fresh, not the snapshot's health, then decides whether an update keeps a
   * trip Estimated (`updatesContext`).
   */
  readonly updates?: { readonly lastMessage?: number }
}

/**
 * The Paused notice's limit is this many poll intervals after the latest good position answer, so
 * one missed answer ends nothing and two do.
 */
export const LIVE_LIMIT_INTERVALS = 2.5

/** The Paused notice's limit never runs past this, however long the interval. */
export const LIVE_LIMIT_MAX = 4 * 60_000

/** Without SIRI-ET's feed, an update stays current while the snapshot's last good answer is younger than this. */
export const NO_SIGNAL_AFTER = 5 * 60_000

/** SIRI-ET's update feed is fresh while its last message is younger than this. */
export const UPDATES_FRESH = 5 * 60_000

/**
 * The time between two answers of one mode, in seconds: the poll interval, or two of them when
 * the modes alternate.
 */
export function reportInterval(pollInterval: number, positionMode: PositionMode): number {
  return positionMode === 'alternating' ? 2 * pollInterval : pollInterval
}

/** How long after the latest good position answer positions count as paused, in milliseconds. */
export function liveLimit(pollInterval: number, positionMode: PositionMode): number {
  const interval = reportInterval(pollInterval, positionMode) * 1000
  return Math.min(LIVE_LIMIT_INTERVALS * interval, LIVE_LIMIT_MAX)
}

/**
 * When the latest good position answer arrived: the snapshot's own time while the API answers
 * well, else the moment it stopped. A browser whose polls fail keeps an old snapshot, so its
 * answer ages by the clock just as an outage does.
 */
function lastAnswer({ fetched, health }: DataStateContext): number {
  return health.status === 'ok' ? fetched : Math.min(health.since, fetched)
}

/** Whether SIRI-ET's update feed is fresh at `now`: its last message under 5 min old. */
export function feedFresh(lastMessage: number | undefined, now: number): boolean {
  return lastMessage !== undefined && now - lastMessage < UPDATES_FRESH
}

/**
 * The feed's part of the context, from the snapshot's `updates` (or the run's, as it builds them):
 * none while updates are off, so position answers judge updates as before; otherwise the last
 * message the tracker has read, if one has come.
 */
export function updatesContext(feed: {
  readonly kind: string
  readonly lastMessage?: number
}): Pick<DataStateContext, 'updates'> {
  if (feed.kind === 'off') return {}
  return { updates: feed.lastMessage === undefined ? {} : { lastMessage: feed.lastMessage } }
}

/**
 * Whether an update is still current: with SIRI-ET's feed on, while the feed is fresh, its last
 * message under 5 min old; without it, while a position answer has arrived in
 * the last 5 min. Silence is not judged per trip, since SIRI-ET sends a trip's update only when
 * something changes.
 */
function updatesCurrent(context: DataStateContext): boolean {
  const { now, updates } = context
  if (!updates) return now - lastAnswer(context) < NO_SIGNAL_AFTER
  return feedFresh(updates.lastMessage, now)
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
