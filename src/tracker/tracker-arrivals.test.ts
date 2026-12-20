import { describe, expect, it } from '@effect/vitest'
import { Effect, References } from 'effect'
import { TestClock } from 'effect/testing'
import { join } from 'node:path'
import { recordingDir } from './recording/layer'
import { stoppedCpu } from './report'
import { trackerLayer } from './runtime'
import { fixtureTimetable } from './testing'
import { loadTimetable } from './timetable'
import { Tracker } from './tracker'

// A stop's arrivals (docs/screens.md, "Stop panel"): the trips arriving at its platforms in the
// next 30 minutes, from the timetable plus the snapshot's delays, on the fixture timetable from
// 07:20 in Copenhagen on Tuesday 2026-06-16, with updates off.
const timetable = await fixtureTimetable()
const siriTimetable = await loadTimetable(join(recordingDir('siri-et'), 'timetable'))

const onTimetable = trackerLayer({ timetable })

/** A moment on the fixture's day, by its Copenhagen clock time. */
const at = (hours: number, minutes: number, seconds = 0) =>
  Date.UTC(2026, 5, 16, hours - 2, minutes, seconds)

/** A run a minute from 07:20 to `minutes` past 7. */
const playTo = (minutes: number) =>
  Effect.gen(function* () {
    const tracker = yield* Tracker
    for (let minute = 20; minute <= minutes; minute++) {
      yield* TestClock.setTime(at(7, minute))
      yield* tracker.getSnapshot
    }
  })

const arrivalsAt = (stopId: string) =>
  Effect.gen(function* () {
    return yield* (yield* Tracker).getStopArrivals(stopId)
  })

/** Nørreport St., where buses and S-tog arrive in the next half hour. */
const NORREPORT = '27532'

/** Refshaleøen, where the 991 from 07:30 arrives at 07:47 and leaves at 07:53. */
const REFSHALEOEN = '48645'

/** Bella Center St., where M1 towards Vestamager arrives at 07:22 and 07:26. */
const BELLA_CENTER = '8603313'

/** Vestamager St., where M1 from Vanløse ends at 07:26 and 07:30, and leaves before 07:21. */
const VESTAMAGER = '8603317'

/** Hillerød St., where the first trip to arrive, the A from Hundige, ends at 08:11. */
const HILLEROD = '8600683'

/** København H, where the SIRI-ET recording's IC arrives late. */
const KOBENHAVN_H = '8600626'

describe('the trips arriving at a stop', () => {
  it.effect(
    'lists each arriving in the next 30 minutes, where it comes from, at its timetabled arrival',
    () =>
      Effect.gen(function* () {
        yield* playTo(21)
        const answer = (yield* arrivalsAt(NORREPORT))!
        expect(answer.stop.name).toBe('Nørreport St.')
        expect(
          answer.arrivals.map(({ line, origin, headsign, scheduled, expected, state }) => ({
            line,
            origin,
            headsign,
            scheduled,
            expected,
            state,
          })),
        ).toEqual([
          {
            line: 'E',
            origin: 'Holte St.',
            headsign: 'Køge St.',
            scheduled: at(7, 27),
            expected: undefined,
            state: 'timetable-only',
          },
          {
            line: '5C',
            origin: 'Sundbyvester Plads',
            headsign: 'Husum Torv',
            scheduled: at(7, 36),
            expected: undefined,
            state: 'timetable-only',
          },
          {
            line: 'A',
            origin: 'Hundige St.',
            headsign: 'Hillerød St.',
            scheduled: at(7, 36),
            expected: undefined,
            state: 'timetable-only',
          },
          {
            line: '5C',
            origin: 'Herlev Hospital, Sløjfen',
            headsign: 'Sundbyvester Plads',
            scheduled: at(7, 39),
            expected: undefined,
            state: 'timetable-only',
          },
          {
            line: 'A',
            origin: 'Hillerød St.',
            headsign: 'Hundige St.',
            scheduled: at(7, 39),
            expected: undefined,
            state: 'timetable-only',
          },
          {
            line: '5C',
            origin: 'Husum Torv, Sløjfen',
            headsign: 'Sundbyvester Plads',
            scheduled: at(7, 44),
            expected: undefined,
            state: 'timetable-only',
          },
          {
            line: '5C',
            origin: 'Sundbyvester Plads',
            headsign: 'Husum Torv',
            scheduled: at(7, 45),
            expected: undefined,
            state: 'timetable-only',
          },
          {
            line: 'A',
            origin: 'Hundige St.',
            headsign: 'Hillerød St.',
            scheduled: at(7, 46),
            expected: undefined,
            state: 'timetable-only',
          },
          {
            line: 'E',
            origin: 'Køge St.',
            headsign: 'Holte St.',
            scheduled: at(7, 48),
            expected: undefined,
            state: 'timetable-only',
          },
          {
            line: 'A',
            origin: 'Hillerød St.',
            headsign: 'Hundige St.',
            scheduled: at(7, 49),
            expected: undefined,
            state: 'timetable-only',
          },
        ])
        expect(answer.source).toEqual({ kind: 'timetable' })
        expect(answer.fetched).toBe(at(7, 21))
      }).pipe(Effect.provide(onTimetable)),
  )

  it.effect(
    'lists a trip at its arrival, not its departure, and leaves out one that has arrived',
    () =>
      Effect.gen(function* () {
        yield* playTo(21)
        // The 991 from 07:00 arrived at 07:17 and stands until 07:23; the one from 07:30 arrives at
        // 07:47, off the map and so Timetable only, and leaves at 07:53.
        expect((yield* arrivalsAt(REFSHALEOEN))!.arrivals).toEqual([
          {
            trip: 'bus.991.7ce514fd98.20260616.0730',
            line: '991',
            mode: 'bus',
            colour: 'perron-color-transit-mode-bus',
            origin: 'Orientkaj St.',
            headsign: 'Teglholmen',
            platform: REFSHALEOEN,
            scheduled: at(7, 47),
            state: 'timetable-only',
          },
        ])
      }).pipe(Effect.provide(onTimetable)),
  )

  it.effect(
    'reads the Metro’s arrivals as an interval from its planned arrivals, its last stop’s too',
    () =>
      Effect.gen(function* () {
        yield* playTo(21)
        const bellaCenter = (yield* arrivalsAt(BELLA_CENTER))!
        expect(bellaCenter.arrivals).toEqual([])
        expect(bellaCenter.intervals).toEqual([
          {
            line: 'M1',
            mode: 'metro',
            colour: 'perron-color-transit-line-m1',
            origin: 'Vanløse St.',
            headsign: 'Vestamager St. (Metro)',
            platform: BELLA_CENTER,
            every: { from: 4, to: 4 },
          },
        ])
        // M1 ends at Vestamager St. at 07:26 and 07:30; the trips that leave it left at 07:01
        // and 07:05.
        const vestamager = (yield* arrivalsAt(VESTAMAGER))!
        expect(vestamager.intervals).toEqual([
          expect.objectContaining({ line: 'M1', origin: 'Vanløse St.', every: { from: 4, to: 4 } }),
        ])
        expect((yield* (yield* Tracker).getStopDepartures(VESTAMAGER))!.intervals).toEqual([])
      }).pipe(Effect.provide(onTimetable)),
  )

  it.effect('lists none when nothing arrives in the next 30 minutes', () =>
    Effect.gen(function* () {
      yield* playTo(21)
      const answer = (yield* arrivalsAt(HILLEROD))!
      expect(answer.arrivals).toEqual([])
      expect(answer.intervals).toEqual([])
    }).pipe(Effect.provide(onTimetable)),
  )

  it.effect('answers none for a stop the timetable doesn’t know', () =>
    Effect.gen(function* () {
      yield* playTo(20)
      expect(yield* arrivalsAt('nowhere')).toBeUndefined()
    }).pipe(Effect.provide(onTimetable)),
  )
})

describe('a stop’s arrivals, on SIRI-ET’s delays', () => {
  // The timetable source with `MYLDER_UPDATES=recording:siri-et`, on Saturday 31 October 2026, at
  // 09:30 in Copenhagen: København H, where an IC arrives 7 min late.
  const onDelays = trackerLayer({
    timetable: siriTimetable,
    updates: { kind: 'recording', folder: 'siri-et' },
    cpu: stoppedCpu,
  })

  it.effect('carry the snapshot’s delays and states', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse('2026-10-31T09:30:00+01:00'))
      const tracker = yield* Tracker
      const { trips } = yield* tracker.getSnapshot
      const answer = (yield* tracker.getStopArrivals(KOBENHAVN_H))!
      expect(answer.source.kind).toBe('timetable')
      // Each Estimated trip arriving whose next calls the snapshot times here, at the time it gives.
      const timed = answer.arrivals.flatMap((row) => {
        const trip = trips.find((each) => each.key === row.trip)
        const call = trip?.next.find((each) => each.stop === KOBENHAVN_H)
        return trip?.state === 'estimated' && call ? [{ row, trip, call }] : []
      })
      expect(timed.some(({ call, row }) => (call.arrival ?? call.time) > row.scheduled)).toBe(true)
      for (const { row, trip, call } of timed) {
        expect(row.expected).toBe(call.arrival ?? call.time)
        expect(row.state).toBe(trip.state)
      }
    }).pipe(Effect.provideService(References.MinimumLogLevel, 'Warn'), Effect.provide(onDelays)),
  )
})
