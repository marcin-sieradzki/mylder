// The cancellations the Disruptions tab lists (docs/screens.md, "Disruptions"): the trips SIRI-ET
// cancelled whole, and the trips that skip calls still ahead of them, read from the snapshot alone,
// after the mode filters. A call the trip has already passed is old news, so it is left out.
import type { Mode } from '../timetable/format'
import type { SnapshotTrip } from '../tracker/index'

/** A trip that runs but skips some of its calls ahead: their indexes in its pattern, in order. */
export interface SkippedCalls {
  readonly trip: SnapshotTrip
  readonly skipped: readonly number[]
}

export interface Cancellations {
  /** The trips cancelled whole. */
  readonly trips: readonly SnapshotTrip[]
  /** The trips that skip calls ahead of them. */
  readonly calls: readonly SkippedCalls[]
}

/** The modes in the Vehicles list's line order; the light rail sits with the trains. */
const MODE_ORDER: readonly Mode[] = ['metro', 's-tog', 'train', 'light-rail', 'bus']

const lines = new Intl.Collator('da', { numeric: true })

/** By mode, then by line as a rider reads them (5C before 12), then the soonest next call. */
function byLine(a: SnapshotTrip, b: SnapshotTrip): number {
  return (
    MODE_ORDER.indexOf(a.mode) - MODE_ORDER.indexOf(b.mode) ||
    lines.compare(a.line, b.line) ||
    (a.next[0]?.time ?? 0) - (b.next[0]?.time ?? 0) ||
    (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  )
}

/** The calls ahead a trip skips: its cancelled calls from its first call ahead on. */
function skippedAhead(trip: SnapshotTrip): number[] {
  const ahead = trip.next[0]?.index
  if (ahead === undefined || !trip.cancelledCalls) return []
  return trip.cancelledCalls.filter((index) => index >= ahead)
}

/** The cancellations among `trips`, leaving out the modes in `hidden`, each list in line order. */
export function cancellationsOf(
  trips: readonly SnapshotTrip[],
  hidden: ReadonlySet<Mode>,
): Cancellations {
  const shown = trips.filter((trip) => !hidden.has(trip.mode)).toSorted(byLine)
  const calls: SkippedCalls[] = []
  for (const trip of shown) {
    if (trip.cancelled) continue
    const skipped = skippedAhead(trip)
    if (skipped.length > 0) calls.push({ trip, skipped })
  }
  return { trips: shown.filter((trip) => trip.cancelled), calls }
}

/** How many rows the cancellations make, as the tab counts them. */
export const rowsIn = ({ trips, calls }: Cancellations) => trips.length + calls.length
