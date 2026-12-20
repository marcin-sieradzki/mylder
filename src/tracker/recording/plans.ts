// The saved runs in `recordings/`, as the plans `npm run recordings` saves them from: each the
// tracker on the timetable source over a fixture timetable, or with SIRI-ET's updates from a
// recording's messages, from a moment, for a number of minutes, and the aircraft recordings whose
// snapshots it saves beside their answers.
import 'server-only'

/**
 * A run of the tracker on the timetable source, saved beside the recordings for screen tests: its
 * snapshot of each minute and the route answers its plan names, with its timetable and the moment
 * it starts in `clock.json`, which `MYLDER_TIMETABLE_FROM=<name>` runs the timetable source on.
 */
export interface TimetablePlan {
  /** Its folder in `recordings/`. */
  readonly name: string
  /**
   * The GTFS fixture its timetable is prepared from, a folder in `scripts/timetable/fixtures`:
   * `gtfs`, the real one, when left out.
   */
  readonly fixture?: string
  /** The moment it starts, its `clock.json`. */
  readonly start: number
  /** How many minutes it runs: one tracker run a minute. */
  readonly minutes: number
  /**
   * Route answers saved beside the snapshots, for screen tests: these stops' departures, these
   * stops' arrivals and these trips' details as the stop, arrivals and trip routes answer them from
   * the timetable and the snapshot of the plan's `minute`, counted from 0.
   */
  readonly answers?: {
    readonly minute: number
    readonly stops: readonly string[]
    readonly arrivals?: readonly string[]
    readonly trips?: readonly string[]
  }
}

/** 07:20 in Copenhagen on Tuesday 2026-06-16, when the fixture has trips underway. */
export const RECORDING_START = Date.UTC(2026, 5, 16, 5, 20)

/**
 * The timetable source over the real fixture for ten minutes from 07:20, for screen and map tests.
 */
export const ON_TIMETABLE: TimetablePlan = {
  name: 'timetable-source',
  start: RECORDING_START,
  // To 07:29, the 991 standing Waiting at Orientkaj St. from 07:25.
  minutes: 10,
  // Nørreport, with buses and S-tog; Orientkaj St., where the 991 leaves at 07:30; Hillerød St.,
  // with none in the next 30 minutes; Bella Center St., where the Metro runs to an interval;
  // Refshaleøen, where a bus stands at the stop. An S-tog, a bus and a Metro trip underway, and
  // the 991 that stands Waiting at Orientkaj St.
  answers: {
    minute: 1,
    stops: ['27532', '54307', '8600683', '8603313', '48645'],
    arrivals: ['27532', '8603313', '8600683', '48645'],
    trips: [
      's-tog.A.0bc307e3eb.20260616.0707',
      'bus.5C.32331e0e20.20260616.0707',
      'metro.M1.7f21f99145.20260616.0707',
      'bus.991.7ce514fd98.20260616.0730',
    ],
  },
}

/**
 * The timetable source on the hand-made crowded timetable (scripts/timetable/fixtures/gtfs-crowded):
 * six trains standing at København H at once from 07:20 to 07:24, more than the stop panel lists
 * before "Show all", with the stop's answer of 07:22 saved for screen tests.
 */
export const CROWDED_TIMETABLE: TimetablePlan = {
  name: 'timetable-crowded',
  fixture: 'gtfs-crowded',
  start: RECORDING_START,
  minutes: 5,
  answers: { minute: 2, stops: ['8600626'] },
}

/** 07:20 in Copenhagen on Tuesday 2026-08-25, the day before the fixture's window ends. */
const LAST_WEEK = Date.UTC(2026, 7, 25, 5, 20)

/**
 * The timetable source in its timetable's last week, so the timetable notice shows: one minute,
 * for the verifier to launch on (`launch.sh <run> <port> timetable:timetable-ending`).
 */
export const ENDING_TIMETABLE: TimetablePlan = {
  name: 'timetable-ending',
  start: LAST_WEEK,
  minutes: 1,
}

/** The timetable source's plans, each saved by `npm run recordings`. */
export const TIMETABLE_PLANS: readonly TimetablePlan[] = [
  ON_TIMETABLE,
  CROWDED_TIMETABLE,
  ENDING_TIMETABLE,
]

/** 09:21 in Copenhagen on Saturday 2026-10-31, in the SIRI-ET recording's hour. */
const SIRI_ET_MOMENT = Date.UTC(2026, 9, 31, 8, 21)

/**
 * The timetable source with SIRI-ET's updates from `recordings/siri-et`
 * (`MYLDER_UPDATES=recording:siri-et`), on that recording's own timetable, at its own clock: its
 * snapshots of 09:21 and 09:22 are saved beside its messages for screen tests, with the route
 * answers of 09:22. Bus 102A of 09:04 has two cancelled calls in the first and is cancelled whole
 * in the second. The folder's messages, timetable and clock are recorded, never frozen, so
 * `npm run recordings` rewrites only its `snapshots/` and `answers/`.
 */
export const ON_SIRI_ET: TimetablePlan = {
  name: 'siri-et',
  start: SIRI_ET_MOMENT,
  minutes: 2,
  // Nørreport St., with updated S-tog, trains and buses, others on their timetable, and the Metro
  // on its interval; Otto Mønsteds Plads, which two of bus 68's trips skip; Fændediget, where bus
  // 102A of 09:22 is cancelled whole. Bus 2A, 6 min late at its next stop; bus 4A, 4 min early;
  // bus 68 to Lyngby St., which skips Otto Mønsteds Plads.
  answers: {
    minute: 1,
    stops: ['6584', '30090', '5344'],
    arrivals: ['6584'],
    trips: [
      'bus.2A.643c65fb6f.20261031.0857',
      'bus.4A.a47257f88b.20261031.0900',
      'bus.68.bb4e5908a5.20261031.0916',
    ],
  },
}

/** The plans run with updates from their own folder's SIRI-ET recording. */
export const UPDATES_PLANS: readonly TimetablePlan[] = [ON_SIRI_ET]

/**
 * The folders in `recordings/` that hold the aircraft feed's answers in `aircraft/`, recorded from
 * the feed and never frozen, whose aircraft snapshots `npm run recordings` saves beside them.
 */
export const AIRCRAFT_RECORDINGS: readonly string[] = ['weekday']
