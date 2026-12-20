import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readNetwork } from '../timetable/network.ts'
import type { Snapshot, SnapshotTrip } from '../tracker/index.ts'
import { CATCH_UP_RATE, motionOf, placeAt, targetAt, type Motion } from './motion.ts'

// The timetable source's sixth and seventh minutes, a minute apart, on its own timetable: the
// fixture timetable's real patterns and paths.
const recording = join(process.cwd(), 'recordings', 'timetable-source')
const read = (path: string): unknown => JSON.parse(readFileSync(join(recording, path), 'utf8'))
const manifest = read('timetable/manifest.json') as { files: Record<string, string> }
const network = readNetwork({
  manifest,
  stops: read(`timetable/${manifest.files.stops}`),
  patterns: read(`timetable/${manifest.files.patterns}`),
  paths: read(`timetable/${manifest.files.paths}`),
})
const minute6 = read('snapshots/0006.json') as Snapshot
const minute7 = read('snapshots/0007.json') as Snapshot
const FETCHED = minute6.fetched
const s = (seconds: number) => FETCHED + seconds * 1000

const A = 's-tog.A.0bc307e3eb.20260616.0707'
const A_LATER = 's-tog.A.0bc307e3eb.20260616.0717'
const WAITING = 'bus.991.7ce514fd98.20260616.0730'
const M1_LAST_LEG = 'metro.M1.7f21f99145.20260616.0703'

const tripOf = (snapshot: Snapshot, key: string): SnapshotTrip => {
  const trip = snapshot.trips.find((each) => each.key === key)
  if (!trip) throw new Error(`${key} is not in the snapshot`)
  return trip
}

/** A trip's motion from a snapshot, from where its dot was drawn when the snapshot landed. */
const motion = (
  key: string,
  snapshot: Snapshot = minute6,
  drawn?: { progress: number; at: number },
  change: Partial<SnapshotTrip> = {},
): Motion => {
  const trip = { ...tripOf(snapshot, key), ...change }
  return motionOf(trip, snapshot.fetched, network.pathOf(trip.pattern), drawn)
}

const progressAt = (moving: Motion, time: number) => Math.round(placeAt(moving, time).progress)

describe('where a dot is drawn between polls', () => {
  it('moves at constant speed from its progress at fetch to each next call at its time', () => {
    // A at 15,040 m at fetch, at its next call (15,766 m) 120 s later, then 17,774 m at 240 s.
    const a = motion(A)
    expect(progressAt(a, s(0))).toBe(15040)
    expect(progressAt(a, s(60))).toBe(15403)
    expect(progressAt(a, s(120))).toBe(15766)
    expect(progressAt(a, s(180))).toBe(16770)
  })

  it('places a page opened mid-minute where the trip is now, not where it was at fetch', () => {
    // Opened 34 s after the snapshot was fetched: 34/120 of the way to the next call.
    expect(progressAt(motion(A), s(34))).toBe(15246)
  })

  it('holds a Waiting trip at its first stop until it leaves', () => {
    // The 991 waits at its first stop (0 m) until 300 s, then runs 2,724 m to its next, arriving
    // at 1,320 s and standing there until 1,680 s.
    const waiting = motion(WAITING)
    expect(progressAt(waiting, s(0))).toBe(0)
    expect(progressAt(waiting, s(299))).toBe(0)
    expect(progressAt(waiting, s(990))).toBe(1843)
    expect(progressAt(waiting, s(1500))).toBe(2724)
  })

  it('carries the last speed on past the last next call until the next snapshot', () => {
    // The later A runs 1,694 m in the 120 s before its third next call (12,550 m at 360 s); 60 s
    // more is 847 m.
    expect(progressAt(motion(A_LATER), s(420))).toBe(13397)
  })

  it("never runs past the pattern's end", () => {
    // M1 reaches its last stop, the path's end at 13,743 m, 60 s after fetch.
    const m1 = motion(M1_LAST_LEG)
    expect(progressAt(m1, s(60))).toBe(13743)
    expect(progressAt(m1, s(600))).toBe(13743)
  })
})

describe('a trip standing at a stop', () => {
  // A on its own path, given a call it stands at by hand: it arrives at its stop 5 (at 60 s) and
  // leaves it at 120 s, then reaches its stop 6 at 240 s.
  const path = network.pathOf(tripOf(minute6, A).pattern)
  const at = (index: number) => path.stops[index]
  const standing = (progress: number, arrival: number, departure: number) =>
    motion(A, minute6, undefined, {
      progress,
      next: [
        { index: 5, stop: 'A5', arrival: s(arrival), time: s(departure) },
        { index: 6, stop: 'A6', time: s(240) },
      ],
    })

  it('stands at the stop from its arrival to its departure, then runs on', () => {
    const before = at(5) - 600
    const moving = standing(before, 60, 120)
    expect(placeAt(moving, s(30)).progress).toBeCloseTo(at(5) - 300, 0)
    expect(placeAt(moving, s(60)).progress).toBeCloseTo(at(5), 0)
    expect(placeAt(moving, s(90)).progress).toBeCloseTo(at(5), 0)
    expect(placeAt(moving, s(120)).progress).toBeCloseTo(at(5), 0)
    expect(placeAt(moving, s(180)).progress).toBeCloseTo((at(5) + at(6)) / 2, 0)
  })

  it('stays at the stop it stands at when the snapshot rounded its progress past it', () => {
    // Standing at stop 5 since -30 s; the snapshot carries its progress in whole metres, up to
    // half a metre past the stop.
    const moving = standing(at(5) + 0.5, -30, 30)
    for (const second of [0, 10, 20, 30]) {
      expect(Math.abs(placeAt(moving, s(second)).progress - at(5))).toBeLessThan(1)
    }
    expect(placeAt(moving, s(135)).progress).toBeCloseTo((at(5) + at(6)) / 2, 0)
  })
})

describe('the timetable alone, from one snapshot to the next', () => {
  // The timetable source's six saved minutes: no realtime, so each snapshot only carries on what
  // the one before said, and no dot should move when it lands.
  const folder = join(process.cwd(), 'recordings', 'timetable-source')
  const readIn = (path: string): unknown => JSON.parse(readFileSync(join(folder, path), 'utf8'))
  const files = readIn('timetable/manifest.json') as { files: Record<string, string> }
  const ownNetwork = readNetwork({
    manifest: files,
    stops: readIn(`timetable/${files.files.stops}`),
    patterns: readIn(`timetable/${files.files.patterns}`),
    paths: readIn(`timetable/${files.files.paths}`),
  })
  const minutes = readdirSync(join(folder, 'snapshots'))
    .toSorted()
    .map((file) => readIn(`snapshots/${file}`) as Snapshot)

  it('puts every dot where the snapshot before had it, within a metre', () => {
    let compared = 0
    for (const [i, landed] of minutes.slice(1).entries()) {
      const before = minutes[i]
      for (const trip of landed.trips) {
        const was = before.trips.find((each) => each.key === trip.key)
        if (!was || was.pattern !== trip.pattern || was.waiting || trip.waiting) continue
        const path = ownNetwork.pathOf(trip.pattern)
        const drawn = placeAt(motionOf(was, before.fetched, path), landed.fetched).progress
        const target = placeAt(motionOf(trip, landed.fetched, path), landed.fetched).progress
        expect({
          trip: trip.key,
          at: landed.fetched,
          gap: Math.abs(target - drawn) > 1 ? Math.round(target - drawn) : 0,
        }).toEqual({
          trip: trip.key,
          at: landed.fetched,
          gap: 0,
        })
        compared++
      }
    }
    expect(compared).toBeGreaterThan(50)
  })
})

describe('where a dot goes when a new snapshot lands', () => {
  // The seventh minute was fetched at 60 s and lands at 65 s. On the sixth minute's timeline A
  // is drawn at 15,433 m then; the seventh agrees, unless an update moves it.
  const LANDED = s(65)
  const drawn = { progress: placeAt(motion(A), LANDED).progress, at: LANDED }
  /** A's motion from the seventh minute, with its progress at fetch moved by an update. */
  const moved = (progress: number, change: Partial<SnapshotTrip> = {}) =>
    motion(A, minute7, drawn, { progress, ...change })

  it('carries on unchanged when the new timeline agrees with the old', () => {
    const same = motion(A, minute7, drawn)
    expect(progressAt(same, LANDED)).toBe(15433)
    expect(progressAt(same, s(100))).toBe(15645)
  })

  /** Where the dot is drawn every 100 ms for 2 minutes after it lands, as frames would draw it. */
  const frames = (moving: Motion) =>
    Array.from({ length: 1201 }, (_, i) => placeAt(moving, LANDED + i * 100).progress)
  /** The most a dot moves in one 100 ms frame on its timeline, at the fastest pace it has. */
  const fastest = (moving: Motion) =>
    Math.max(
      ...moving.timeline.slice(1).map((point, i) => {
        const before = moving.timeline[i]
        const span = point.time - before.time
        return span > 0 ? ((point.progress - before.progress) / span) * 100 : 0
      }),
    )

  it('speeds up to catch a timeline ahead of it, from where it stands, never jumping', () => {
    // Moved 150 m further on, to 15,553 m at 60 s, then 3.55 m/s to its next call: on that pace
    // the new timeline passed 15,433 m 39 s before the snapshot landed, so the dot runs twice as
    // fast for 39 s and is on it from then on.
    const ahead = moved(15553)
    const drawnAt = frames(ahead)
    expect(Math.round(drawnAt[0])).toBe(15433)
    const limit = CATCH_UP_RATE * fastest(ahead) + 0.01
    drawnAt.slice(1).forEach((progress, i) => {
      expect(progress).toBeGreaterThanOrEqual(drawnAt[i])
      expect(progress - drawnAt[i]).toBeLessThanOrEqual(limit)
    })
    expect(placeAt(ahead, LANDED + 30_000).progress).toBeLessThan(targetAt(ahead, LANDED + 30_000))
    expect(placeAt(ahead, LANDED + 40_000).progress).toBeCloseTo(
      targetAt(ahead, LANDED + 40_000),
      3,
    )
    expect(placeAt(ahead, LANDED + 1000).opacity).toBe(1)
  })

  it('slows down to let a timeline behind it catch up, never running back', () => {
    // Moved 300 m short, to 15,103 m at 60 s, then 11.05 m/s: the new timeline reaches the
    // drawn dot 30 s after the snapshot was fetched, so the dot runs at half pace for 50 s.
    const behind = moved(15103)
    const drawnAt = frames(behind)
    expect(Math.round(drawnAt[0])).toBe(15433)
    drawnAt.slice(1).forEach((progress, i) => expect(progress).toBeGreaterThanOrEqual(drawnAt[i]))
    expect(placeAt(behind, LANDED + 10_000).progress).toBeGreaterThan(15433)
    expect(placeAt(behind, LANDED + 10_000).progress).toBeGreaterThan(
      targetAt(behind, LANDED + 10_000),
    )
    expect(placeAt(behind, LANDED + 40_000).progress).toBeGreaterThan(
      targetAt(behind, LANDED + 40_000),
    )
    expect(placeAt(behind, LANDED + 51_000).progress).toBeCloseTo(
      targetAt(behind, LANDED + 51_000),
      3,
    )
  })

  it('keeps moving at the new pace when its new timeline is only a little behind', () => {
    // Moved 100 m short, to 15,303 m at 60 s, then 7.72 m/s: it reaches 15,433 m at 76.8 s,
    // so the dot runs at half pace for 24 s rather than stopping dead.
    const jitter = moved(15303)
    expect(progressAt(jitter, LANDED)).toBe(15433)
    expect(placeAt(jitter, s(70)).progress).toBeCloseTo(15433 + 0.5 * 7.72 * 5, 0)
    expect(placeAt(jitter, s(95)).progress).toBeCloseTo(targetAt(jitter, s(95)), 3)
  })

  it('holds just past a trip standing still, never running back to it', () => {
    // The seventh minute has A stand at 15,404 m with no call ahead, 29 m behind the dot.
    const standing = moved(15404, { next: [] })
    expect(progressAt(standing, LANDED)).toBe(15433)
    expect(progressAt(standing, s(120))).toBe(15433)
  })

  it('fades and jumps to a timeline more than 2 minutes off, never drawing a point between', () => {
    // Moved past its next call, to 17,000 m at 60 s, then 17,774 m at 240 s: at 4.3 m/s the new
    // timeline passed the drawn dot 6 minutes earlier.
    const far = moved(17000, { next: tripOf(minute7, A).next.slice(1) })
    const fading = placeAt(far, LANDED + 100)
    expect(Math.round(fading.progress)).toBe(15433)
    expect(fading.opacity).toBeLessThan(1)
    for (let after = 0; after <= 1000; after += 50) {
      const progress = progressAt(far, LANDED + after)
      expect(progress === 15433 || progress >= 17022).toBe(true)
    }
    // A second on, it is on the new timeline: 17,000 m plus 6 s at 4.3 m/s, wholly drawn.
    const landed = placeAt(far, LANDED + 1000)
    expect(landed.progress).toBeCloseTo(17025.8, 0)
    expect(landed.opacity).toBe(1)
  })
})
