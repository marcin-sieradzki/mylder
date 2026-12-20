import { describe, expect, it } from '@effect/vitest'
import { Effect, References } from 'effect'
import { TestClock } from 'effect/testing'
import { join } from 'node:path'
import { recordingDir } from './recording/layer'
import { stoppedCpu } from './report'
import { trackerLayer } from './runtime'
import { loadTimetable } from './timetable'
import { Tracker } from './tracker'

// An opened trip answers from the timetable and the snapshot alone (docs/screens.md, "Vehicle
// detail"), with SIRI-ET's delays.

const siriTimetable = await loadTimetable(join(recordingDir('siri-et'), 'timetable'))

describe('an opened trip, on SIRI-ET’s delays', () => {
  // The timetable source with `MYLDER_UPDATES=recording:siri-et`, on Saturday 31 October 2026, at
  // 09:30 in Copenhagen, when the snapshot has trips late by SIRI-ET's updates.
  const onDelays = trackerLayer({
    timetable: siriTimetable,
    updates: { kind: 'recording', folder: 'siri-et' },
    cpu: stoppedCpu,
  })

  it.effect('gets the snapshot’s delay, its next call expected by it', () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(Date.parse('2026-10-31T09:30:00+01:00'))
      const tracker = yield* Tracker
      const { trips } = yield* tracker.getSnapshot
      const late = trips.filter((trip) => trip.delay !== undefined && trip.delay > 0)
      expect(late.length).toBeGreaterThan(0)
      for (const trip of late.slice(0, 10)) {
        const answer = (yield* tracker.getTripDetail(trip.key))!
        expect(answer.source.kind).toBe('timetable')
        expect(answer.delay).toBe(trip.delay)
        const call = answer.calls[trip.next[0].index]
        expect(call.expectedDeparture! - call.departure).toBe(trip.delay! * 1000)
      }
    }).pipe(Effect.provideService(References.MinimumLogLevel, 'Warn'), Effect.provide(onDelays)),
  )
})
