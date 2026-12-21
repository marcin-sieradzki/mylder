// The tracker run (docs/live-data.md, "A run a minute"): whoever asks, at most once a minute, take
// the lease for the run or serve the stored snapshot; read SIRI-ET's update table, join it to the
// timetable and the stored history, run the domain rules for every trip on the map, store the
// snapshot and the history, and return the snapshot. No call is made for positions or boards: the
// stop and trip answers are answers.ts's, from the timetable and the stored snapshot
// (`stop-board.ts`).
import 'server-only'
import { Clock, Context, Effect, Layer } from 'effect'
import { feedFresh, updatesContext } from '../domain/data-state.ts'
import {
  findStop,
  plannedTrip,
  tripDetailOf,
  tripsByKey,
  type StopArrivals,
  type StopDepartures,
  type TripDetail,
} from './answers.ts'
import { MIN_CDN_SECONDS } from './caching.ts'
import { stopAnswer, stopArrivalsAnswer } from './stop-board.ts'
import { buildTrips, type History } from './build.ts'
import { countBy, CpuClock, RUNNING_OUT_DAYS, runLine, STALE_DAYS, timetableAge } from './report.ts'
import type { Snapshot } from './snapshot.ts'
import { Store } from './store.ts'
import type { Timetable } from './timetable.ts'
import { joinTable, NO_UPDATES, UpdateFeed } from './updates.ts'

/** How often the tracker runs and the browser polls, in seconds. */
export const POLL_INTERVAL = 60

export interface TrackerSettings {
  /** What the store's keys are kept under, so a saved folder's runs never share the deployed one's. */
  readonly keyPrefix: string
}

export class TrackerConfig extends Context.Service<TrackerConfig, TrackerSettings>()(
  'mylder/tracker/TrackerConfig',
) {}

export class TimetableService extends Context.Service<TimetableService, Timetable>()(
  'mylder/tracker/Timetable',
) {}

export interface TrackerShape {
  readonly getSnapshot: Effect.Effect<Snapshot>
  readonly getStopDepartures: (stopId: string) => Effect.Effect<StopDepartures | undefined>
  /** A stop's arrivals, the stop panel's second answer, asked for only while its tab is open. */
  readonly getStopArrivals: (stopId: string) => Effect.Effect<StopArrivals | undefined>
  readonly getTripDetail: (tripKey: string) => Effect.Effect<TripDetail | undefined>
  /** The tracker's own clock, which a recording sets, for the routes' cache headers. */
  readonly now: Effect.Effect<number>
}

export class Tracker extends Context.Service<Tracker, TrackerShape>()('mylder/tracker/Tracker') {}

const SNAPSHOT_SECONDS = 86_400

/** How long a run's lease holds: past any run. */
const LEASE_SECONDS = 60

/** The later of two moments, either of which may be missing. */
const latest = (a: number | undefined, b: number | undefined) =>
  a === undefined ? b : b === undefined ? a : Math.max(a, b)

export const layer: Layer.Layer<
  Tracker,
  never,
  TrackerConfig | TimetableService | Store | CpuClock | UpdateFeed
> = Layer.effect(
  Tracker,
  Effect.gen(function* () {
    const config = yield* TrackerConfig
    const timetable = yield* TimetableService
    const store = yield* Store
    const cpu = yield* CpuClock
    const feed = yield* UpdateFeed
    const key = (name: string) => `${config.keyPrefix}:${name}`

    // The in-memory store keeps the snapshot and history as built; the Redis adapter (#56)
    // decodes them on the way back.
    const stored = store
      .get(key('snapshot'))
      .pipe(Effect.map((value) => value as Snapshot | undefined))
    const storedHistory = store
      .get(key('history'))
      .pipe(Effect.map((value) => value as History | undefined))
    /**
     * Builds a snapshot at a moment from the timetable, SIRI-ET's table and the history, and the
     * history to keep. `cpuFrom` is the CPU clock when the run began.
     */
    const snapshotAt = (now: number, previous: Snapshot | undefined, cpuFrom: number) =>
      Effect.gen(function* () {
        // SIRI-ET's table, one read a run, joined to the trips it updates. The feed's last message
        // is the latest any run has read, so a run without the table, such as one whose fetch
        // failed, leaves the feed fresh until no message has come for 5 min (docs/data-states.md,
        // rule 3), and the quiet feed's card and No signal trips keep its time.
        const table = yield* feed.table(now)
        const joined = table ? joinTable(timetable, table) : NO_UPDATES
        const lastMessage = latest(table?.lastMessageAt, previous?.updates.lastMessage)
        const { trips, history } = buildTrips({
          timetable,
          now,
          history: yield* storedHistory,
          updates: joined.trips,
          context: updatesContext({ kind: feed.updates.kind, lastMessage }),
        })
        const serviceDay = timetable.serviceDaysAt(now).at(-1)!
        const age = timetableAge(timetable.manifest, serviceDay)
        const snapshot: Snapshot = {
          fetched: now,
          nextDue: now + POLL_INTERVAL * 1000,
          pollInterval: POLL_INTERVAL,
          serviceDay,
          timetableVersion: timetable.manifest.version,
          ...(age.daysLeft < RUNNING_OUT_DAYS ? { timetableRunningOut: true as const } : {}),
          store: 'ok',
          source: { kind: 'timetable' },
          updates: {
            kind: feed.updates.kind,
            ...(lastMessage === undefined ? {} : { lastMessage }),
            fresh: feedFresh(lastMessage, now),
            withUpdate: countBy(
              trips.filter((trip) => trip.updated !== undefined),
              'mode',
            ),
            unmatched: joined.unmatched,
          },
          status: {
            modes: countBy(trips, 'mode'),
            states: countBy(trips, 'state'),
            cpuMs: Math.round((yield* cpu) - cpuFrom),
            timetable: age,
          },
          trips,
        }
        return { snapshot, history }
      })

    const getSnapshot = Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis
      const previous = yield* stored
      if (previous && now < previous.nextDue) return previous
      // One lease for each run, named by the moment it falls due, so whatever the poll interval
      // only one request makes it.
      const lease = key(`lease:${previous?.nextDue ?? 'first'}`)
      const leased = yield* store.setIfAbsent(lease, now, LEASE_SECONDS)
      if (!leased) {
        // Another request holds this run: serve what is stored, or the timetable alone, due
        // again in a few seconds so the CDN asks soon.
        if (previous) return previous
        const { snapshot } = yield* snapshotAt(now, previous, yield* cpu)
        return { ...snapshot, nextDue: now + MIN_CDN_SECONDS * 1000 }
      }
      // A request slowed between its read and the lease may take it after the lease ran out on
      // a run that already stored its snapshot: then that snapshot is served, not run again.
      const storedSince = yield* stored
      if (storedSince && storedSince.nextDue !== previous?.nextDue) return storedSince
      const { snapshot, history } = yield* snapshotAt(now, previous, yield* cpu)
      yield* store.set(key('snapshot'), snapshot, SNAPSHOT_SECONDS)
      yield* store.set(key('history'), history, SNAPSHOT_SECONDS)
      yield* Effect.logInfo('Tracker run', runLine(snapshot))
      const { prepared, daysOld } = snapshot.status.timetable
      if (daysOld > STALE_DAYS) {
        yield* Effect.logWarning(
          `Tracker run: the timetable was prepared ${daysOld} days ago, on ${prepared}; its job may have stopped`,
        )
      }
      return snapshot
    })

    // An unknown stop or trip answers without a run.
    const getStopDepartures = (stopId: string) =>
      Effect.gen(function* () {
        const found = findStop(timetable, stopId)
        if (!found) return undefined
        const snapshot = yield* getSnapshot
        const history = yield* storedHistory
        return yield* stopAnswer({ timetable, snapshot, history }, found)
      })

    const getStopArrivals = (stopId: string) =>
      Effect.gen(function* () {
        const found = findStop(timetable, stopId)
        if (!found) return undefined
        const snapshot = yield* getSnapshot
        return stopArrivalsAnswer({ timetable, snapshot }, found)
      })

    const getTripDetail = (tripKey: string) =>
      Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis
        const trip = plannedTrip(timetable, tripKey, now)
        if (!trip) return undefined
        const snapshot = yield* getSnapshot
        return tripDetailOf(timetable, snapshot, trip, tripsByKey(snapshot).get(trip.key), now)
      })

    return {
      getSnapshot,
      getStopDepartures,
      getStopArrivals,
      getTripDetail,
      now: Clock.currentTimeMillis,
    }
  }),
)
