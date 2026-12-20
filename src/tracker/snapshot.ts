// The snapshot (docs/live-data.md, "The snapshot"): one whole-city answer every browser polls, the
// same bytes for every viewer and both languages, so it carries codes and times, never words.
// Defined once here as a schema; the browser imports its types only. Times are milliseconds
// since the epoch, intervals and delays seconds.
import 'server-only'
import { Schema } from 'effect'

const optional = Schema.optionalKey

export const DataState = Schema.Literals(['estimated', 'timetable-only', 'no-signal'])

export const Mode = Schema.Literals(['bus', 'metro', 's-tog', 'train', 'light-rail'])

/**
 * One of the calls ahead of a trip, cancelled or not, which its dot moves through: its index in the
 * pattern, its platform, when it arrives and when it leaves. Its next call is the first it still
 * serves.
 */
export const NextCall = Schema.Struct({
  index: Schema.Number,
  stop: Schema.String,
  /**
   * The expected arrival, only when it is before `time`: the trip stands at the stop between the
   * two, so its dot does too.
   */
  arrival: optional(Schema.Number),
  /** The expected departure, or the arrival at the last stop. */
  time: Schema.Number,
})

/** One trip on the map, Waiting or underway, including Timetable only ones. */
export const SnapshotTrip = Schema.Struct({
  key: Schema.String,
  line: Schema.String,
  mode: Mode,
  /** The pattern's index in the timetable version's patterns file. */
  pattern: Schema.Number,
  headsign: Schema.String,
  state: DataState,
  updated: optional(Schema.Number),
  hadRealtime: Schema.Boolean,
  delay: optional(Schema.Number),
  /** Latitude and longitude at fetch time, on the pattern's path. */
  position: Schema.Tuple([Schema.Number, Schema.Number]),
  /** The same point as metres along the pattern's path. */
  progress: Schema.Number,
  next: Schema.Array(NextCall),
  waiting: optional(Schema.Literal(true)),
  cancelled: optional(Schema.Literal(true)),
  extra: optional(Schema.Literal(true)),
  cancelledCalls: optional(Schema.Array(Schema.Number)),
  /**
   * SIRI-ET's delays for the trip, from its latest update (spec #146), kept once the table no
   * longer brings it, as for a No signal trip on a quiet feed; as steps: a call index and the delay
   * in seconds there, listed where the delay changes, the calls between taking the step before
   * them (`expectedTrip`, src/domain/expected-trip.ts). Opened trips and stops time each call by
   * them, as the map moves the trip.
   */
  steps: optional(Schema.Array(Schema.Tuple([Schema.Number, Schema.Number]))),
  /**
   * The index of an Estimated trip's passed call (GLOSSARY.md), from its SIRI-ET update: the last
   * stop it has passed, which it is never drawn before.
   */
  passed: optional(Schema.Number),
})

/** Where the snapshot's trips come from: the timetable, the one source (ADR 0020). */
export const SnapshotSource = Schema.Struct({ kind: Schema.Literal('timetable') })

/**
 * Where the snapshot's updates come from (`MYLDER_UPDATES`, spec #146): SIRI-ET's update table
 * from the listener, the reader over a recording, or none; and how the feed stands.
 */
export const SnapshotUpdates = Schema.Struct({
  kind: Schema.Literals(['off', 'siri', 'recording']),
  /**
   * When the feed's last message was received, from any dataset: the latest a run has read, kept
   * through runs without the table; absent before any has come.
   */
  lastMessage: optional(Schema.Number),
  /** Whether the feed was fresh at fetch time: its last message under 5 min old. */
  fresh: Schema.Boolean,
  /** The snapshot's trips with an update this service day, by mode. */
  withUpdate: Schema.Record(Schema.String, Schema.Number),
  /** The table's journeys that joined no trip, by the mode of their dataset; counted, not drawn. */
  unmatched: Schema.Record(Schema.String, Schema.Number),
})

/** The run's own figures, which the about panel shows and a monitor can poll. */
export const Status = Schema.Struct({
  /** The snapshot's trips by mode and by data state. */
  modes: Schema.Record(Schema.String, Schema.Number),
  states: Schema.Record(Schema.String, Schema.Number),
  /**
   * The instance's CPU time over the run, in milliseconds: an upper bound, as it counts any other
   * request the instance served meanwhile.
   */
  cpuMs: Schema.Number,
  /** The timetable's prepared date, its last covered day, and days left and old, today counted. */
  timetable: Schema.Struct({
    prepared: Schema.String,
    last: Schema.String,
    daysLeft: Schema.Number,
    daysOld: Schema.Number,
  }),
})

export const Snapshot = Schema.Struct({
  fetched: Schema.Number,
  nextDue: Schema.Number,
  pollInterval: Schema.Number,
  serviceDay: Schema.String,
  timetableVersion: Schema.String,
  /** Set when the timetable has under 7 days of service left, for the page's notice. */
  timetableRunningOut: optional(Schema.Literal(true)),
  store: Schema.Literals(['ok', 'unavailable']),
  source: SnapshotSource,
  updates: SnapshotUpdates,
  status: Status,
  trips: Schema.Array(SnapshotTrip),
})

export type Snapshot = typeof Snapshot.Type
export type SnapshotTrip = typeof SnapshotTrip.Type
export type NextCall = typeof NextCall.Type
export type SnapshotUpdates = typeof SnapshotUpdates.Type
