// Where each dot is drawn between polls, as docs/live-data.md gives it ("Opening mid-minute",
// "Moving between polls"): a trip's timeline from the snapshot, its progress at fetch and then
// each next call's stop from its arrival to its departure, which the dot follows at constant speed
// by the domain's motion rules; and, when a new snapshot lands, how the dot reaches the new
// timeline from where it is drawn: it runs on that timeline on a clock of its own, set where the
// dot stands, which speeds up or slows down until it shows the time again. Times are on the
// server's clock, in milliseconds since the epoch; distances are metres along the pattern's path.
import 'client-only'
import { progressAt, type MeasuredPath, type Timeline } from '../domain/trip-motion.ts'
import type { SnapshotTrip } from '../tracker/index.ts'

/** A dot behind its new timeline runs this many times as fast as it, until it catches up. */
export const CATCH_UP_RATE = 2

/** A dot ahead of its new timeline runs at this share of its pace, until the timeline catches up. */
export const SLOW_DOWN_RATE = 0.5

/** A dot more than this far off its new timeline, in time, fades and jumps instead. */
export const CATCH_UP_WITHIN = 2 * 60_000

/**
 * A dot that can't run on its new timeline from where it stands, past the stop it waits at or
 * ahead of a trip standing still, holds there while its target is at most this far behind.
 */
export const HOLD_BEHIND = 150

/** How long a dot takes to fade out where it is drawn and in again at its new target. */
export const FADE_FOR = 500

/** Where a dot was drawn when its new timeline arrived. */
export interface Drawn {
  readonly progress: number
  readonly at: number
}

/**
 * How a dot reaches its new timeline from where it was drawn: on a clock of its own that starts
 * `lag` ms off the time, behind when negative, and runs faster or slower until it shows the time;
 * by holding until its target passes it; or by fading out and in at its target.
 */
type Approach =
  | { readonly approach: 'catch-up'; readonly lag: number }
  | { readonly approach: 'hold' }
  | { readonly approach: 'fade' }

/** A trip's way along its pattern's path from one snapshot, and how its dot joins it. */
export interface Motion {
  readonly timeline: Timeline
  readonly length: number
  /**
   * The farthest along its path it goes: the stop of the call it waits at, for an Estimated trip
   * with a passed call (docs/data-states.md, "Where a trip is drawn"); none for any other trip.
   */
  readonly upTo?: number
  readonly from?: Drawn & Approach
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
  const calls = trip.next
    .flatMap(({ index, arrival, time }) => {
      const progress = path.stops[index]
      return arrival === undefined
        ? [{ time, progress }]
        : [
            { time: arrival, progress },
            { time, progress },
          ]
    })
    .filter((call) => call.time > fetched && call.progress >= trip.progress - ROUNDED)
    // Calls whose times a falling delay squeezed together are passed at one moment: the dot runs
    // straight on to the last of them, rather than leaping between them in a frame.
    .filter(
      (call, i, all) => all[i + 1]?.time !== call.time || all[i + 1].progress === call.progress,
    )
  // A trip at a stop stands at it: its rounded progress is the stop's.
  const atStop = calls[0] && Math.abs(calls[0].progress - trip.progress) <= ROUNDED
  const start = { time: fetched, progress: atStop ? calls[0].progress : trip.progress }
  return [
    start,
    ...calls.map((call) => ({ ...call, progress: Math.max(call.progress, start.progress) })),
  ]
}

/**
 * A trip's motion from a snapshot fetched at `fetched`, along its pattern's `path`. A dot already
 * `drawn` reaches the new timeline from there without a jump: it runs on the timeline from the
 * moment that puts it where it stands, up to twice as fast while it is behind and at half speed
 * while it is ahead, until that moment is now. A dot more than 2 minutes off fades and jumps; one
 * the timeline can't put where it stands holds there for a target under 150 m behind, and fades
 * to any other. A dot not yet drawn starts where the timeline puts it.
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
  return drawn ? { ...motion, from: { ...drawn, ...approach(motion, drawn) } } : motion
}

/** Where a trip's timeline puts it at `now`, never past the stop it waits at. */
export const targetAt = (motion: Motion, now: number): number =>
  Math.min(progressAt(motion.timeline, now, motion.length), motion.upTo ?? Infinity)

/**
 * The first speed the timeline moves at, in metres a millisecond, which carries it back before its
 * start: where a dot behind the snapshot's own position was, on the same pace.
 */
function speedBefore(timeline: Timeline): number {
  for (let i = 1; i < timeline.length; i++) {
    const from = timeline[i - 1]
    const to = timeline[i]
    if (to.progress > from.progress && to.time > from.time) {
      return (to.progress - from.progress) / (to.time - from.time)
    }
  }
  return 0
}

/** Where the timeline puts a trip at `time`, carried back at its first pace before it starts. */
function alongAt(motion: Motion, time: number): number {
  const first = motion.timeline[0]
  if (!first || time >= first.time) return targetAt(motion, time)
  const back = first.progress - speedBefore(motion.timeline) * (first.time - time)
  return Math.min(Math.max(back, 0), motion.upTo ?? Infinity)
}

/**
 * The moments the timeline puts a trip at `progress`, as the earliest and the latest: a span while
 * it stands there. None when it never does: past the stop it waits at, beyond where a standing
 * trip stands, or behind a trip whose timeline never moves.
 */
function momentsAt(motion: Motion, progress: number): { from: number; to: number } | undefined {
  const { timeline } = motion
  const first = timeline[0]
  if (!first || progress > (motion.upTo ?? Infinity)) return undefined
  const points = [...timeline]
  const back = speedBefore(timeline)
  if (progress < first.progress) {
    if (back <= 0) return undefined
    const at = first.time - (first.progress - progress) / back
    return { from: at, to: at }
  }
  const last = points.at(-1)!
  const before = points.at(-2)
  const onward =
    before && last.time > before.time
      ? (last.progress - before.progress) / (last.time - before.time)
      : 0
  // Past its last point it carries on at its last pace: far enough on to pass `progress`.
  if (onward > 0) {
    const beyond = (progress - last.progress) / onward + 60_000
    points.push({ time: last.time + beyond, progress: last.progress + onward * beyond })
  }
  let from: number | undefined
  let to: number | undefined
  for (let i = 0; i < points.length; i++) {
    const point = points[i]
    if (point.progress === progress) {
      from ??= point.time
      to = point.time
      continue
    }
    const previous = points[i - 1]
    if (previous && previous.progress < progress && point.progress > progress) {
      const at =
        previous.time +
        ((progress - previous.progress) / (point.progress - previous.progress)) *
          (point.time - previous.time)
      from ??= at
      to = at
    }
  }
  return from === undefined || to === undefined ? undefined : { from, to }
}

function approach(motion: Motion, drawn: Drawn): Approach {
  if (Math.abs(drawn.progress - targetAt(motion, drawn.at)) < ROUNDED) {
    return { approach: 'catch-up', lag: 0 }
  }
  const moments = momentsAt(motion, drawn.progress)
  if (!moments) {
    const behind = drawn.progress - targetAt(motion, drawn.at)
    return behind > 0 && behind < HOLD_BEHIND ? { approach: 'hold' } : { approach: 'fade' }
  }
  // While the timeline stands where the dot is, the dot is on time: its clock needs no change.
  const lag = Math.min(Math.max(drawn.at, moments.from), moments.to) - drawn.at
  return Math.abs(lag) > CATCH_UP_WITHIN ? { approach: 'fade' } : { approach: 'catch-up', lag }
}

/**
 * The dot's own clock at `since` ms after it landed `lag` ms off the time: running faster while
 * behind and slower while ahead, until it shows the time.
 */
function clockAt(lag: number, since: number): number {
  const rate = lag < 0 ? CATCH_UP_RATE : SLOW_DOWN_RATE
  const until = lag / (1 - rate)
  return since >= until ? 0 : lag + (rate - 1) * since
}

/** Where a trip's dot is drawn at `now`. */
export function placeAt(motion: Motion, now: number): Placement {
  const target = targetAt(motion, now)
  const { from } = motion
  if (!from) return { progress: target, opacity: 1 }
  const since = Math.max(now - from.at, 0)
  switch (from.approach) {
    case 'catch-up': {
      const off = clockAt(from.lag, since)
      return { progress: off === 0 ? target : alongAt(motion, now + off), opacity: 1 }
    }
    case 'hold':
      return { progress: Math.max(from.progress, target), opacity: 1 }
    case 'fade': {
      const half = FADE_FOR / 2
      if (since >= FADE_FOR) return { progress: target, opacity: 1 }
      if (since < half) return { progress: from.progress, opacity: 1 - since / half }
      return { progress: target, opacity: (since - half) / half }
    }
  }
}
