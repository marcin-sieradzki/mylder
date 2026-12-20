// Where each dot is drawn between polls, as docs/live-data.md gives it ("Opening mid-minute",
// "Moving between polls"): a trip's timeline from the snapshot, its progress at fetch and then
// each next call's at its time, which the dot follows at constant speed by the domain's motion
// rules; and, when a new snapshot lands, how the dot reaches the new timeline from where it is
// drawn. Times are on the server's clock, in milliseconds since the epoch; distances are metres
// along the pattern's path.
import 'client-only'
import { progressAt, type MeasuredPath, type Timeline } from '../domain/trip-motion.ts'
import type { SnapshotTrip } from '../tracker/index.ts'

/** A new target this near the drawn dot, along the path, is eased to rather than jumped to. */
export const EASE_WITHIN = 500

/** How long a dot takes to ease to its new target. */
export const EASE_FOR = 1000

/** A new target this little behind the drawn dot is jitter: the dot holds until it catches up. */
export const JITTER_BEHIND = 150

/** How long a dot takes to fade out where it is drawn and in again at its new target. */
export const FADE_FOR = 500

/** Where a dot was drawn when its new timeline arrived. */
export interface Drawn {
  readonly progress: number
  readonly at: number
}

/** How a dot reaches its new timeline from where it was drawn. */
type Approach = 'ease' | 'hold' | 'fade'

/** A trip's way along its pattern's path from one snapshot, and how its dot joins it. */
export interface Motion {
  readonly timeline: Timeline
  readonly length: number
  /**
   * The farthest along its path it goes: the stop of the call it waits at, for an Estimated trip
   * with a passed call (docs/data-states.md, "Where a trip is drawn"); none for any other trip.
   */
  readonly upTo?: number
  readonly from?: Drawn & { readonly approach: Approach }
}

/** Where a dot is drawn at a moment: metres along its path, and how opaque, 0 to 1. */
export interface Placement {
  readonly progress: number
  readonly opacity: number
}

/**
 * How far a snapshot's progress can lie past the point it stands for: the snapshot gives it in
 * whole metres, so a trip standing at a stop can be up to half a metre past it.
 */
const ROUNDED = 1

/**
 * A trip's timeline from a snapshot fetched at `fetched`, along its pattern's `path`: at each next
 * call's stop from its arrival to its departure. A stop the snapshot's rounded progress lies just
 * past is still ahead of it, so a trip standing there stays until it leaves.
 */
function timelineOf(trip: SnapshotTrip, fetched: number, path: MeasuredPath): Timeline {
  const start = { time: fetched, progress: trip.progress }
  const calls = trip.next.flatMap(({ index, arrival, time }) => {
    const progress = path.stops[index]
    return arrival === undefined
      ? [{ time, progress }]
      : [
          { time: arrival, progress },
          { time, progress },
        ]
  })
  const ahead = calls
    .filter((call) => call.time > fetched && call.progress >= start.progress - ROUNDED)
    .map((call) => ({ ...call, progress: Math.max(call.progress, start.progress) }))
  return [start, ...ahead]
}

/**
 * A trip's motion from a snapshot fetched at `fetched`, along its pattern's `path`. A dot
 * already `drawn` reaches the new timeline from there: it eases to a target under 500 m away,
 * holds for one less than 150 m behind, and fades and jumps to one farther. A dot not yet drawn
 * starts where the timeline puts it.
 */
export function motionOf(
  trip: SnapshotTrip,
  fetched: number,
  path: MeasuredPath,
  drawn?: Drawn,
): Motion {
  const timeline = timelineOf(trip, fetched, path)
  const upTo = trip.waitsAt === undefined ? undefined : path.stops[trip.waitsAt]
  const motion: Motion = { timeline, length: path.length, ...(upTo === undefined ? {} : { upTo }) }
  return drawn ? { ...motion, from: approach(motion, drawn) } : motion
}

/** Where a trip's timeline puts it at `now`, never past the stop it waits at. */
export const targetAt = (motion: Motion, now: number): number =>
  Math.min(progressAt(motion.timeline, now, motion.length), motion.upTo ?? Infinity)

function approach(motion: Motion, drawn: Drawn): Motion['from'] {
  const step = targetAt(motion, drawn.at) - drawn.progress
  const how: Approach =
    step < 0 && -step < JITTER_BEHIND ? 'hold' : Math.abs(step) < EASE_WITHIN ? 'ease' : 'fade'
  return { ...drawn, approach: how }
}

/** Slow out of the old place and into the new, 0 to 1. */
const smooth = (share: number) => share * share * (3 - 2 * share)

/** Where a trip's dot is drawn at `now`. */
export function placeAt(motion: Motion, now: number): Placement {
  const target = targetAt(motion, now)
  const { from } = motion
  if (!from) return { progress: target, opacity: 1 }
  const since = now - from.at
  switch (from.approach) {
    case 'hold':
      return { progress: Math.max(from.progress, target), opacity: 1 }
    case 'ease': {
      // The gap between the drawn dot and the new timeline closes, not the dot's own move: it
      // keeps the new timeline's pace from the first frame rather than stopping dead as each
      // snapshot lands and then hurrying to catch up.
      if (since >= EASE_FOR) return { progress: target, opacity: 1 }
      const gap = from.progress - progressAt(motion.timeline, from.at, motion.length)
      const share = smooth(Math.max(since, 0) / EASE_FOR)
      return { progress: target + gap * (1 - share), opacity: 1 }
    }
    case 'fade': {
      const half = FADE_FOR / 2
      if (since >= FADE_FOR) return { progress: target, opacity: 1 }
      if (since < half) return { progress: from.progress, opacity: 1 - Math.max(since, 0) / half }
      return { progress: target, opacity: (since - half) / half }
    }
  }
}
