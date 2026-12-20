import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Snapshot, SnapshotTrip } from '../tracker/index'
import { cancellationsOf } from './cancellations'

// The cancellations the Disruptions tab lists (docs/screens.md, "Disruptions"): SIRI-ET's cancelled
// trips and the calls ahead a trip skips, read from the snapshot alone.

const trip = (key: string, more: Partial<SnapshotTrip> = {}): SnapshotTrip => ({
  key,
  line: '5C',
  mode: 'bus',
  pattern: 0,
  headsign: 'Husum Torv',
  state: 'estimated',
  source: 'timetable',
  hadRealtime: true,
  position: [55.68, 12.57],
  progress: 0,
  next: [
    { index: 4, stop: 's4', time: 1000 },
    { index: 5, stop: 's5', time: 2000 },
    { index: 6, stop: 's6', time: 3000 },
  ],
  ...more,
})

const none = new Set<never>()

describe('the cancellations at a moment', () => {
  it('lists the trips cancelled whole, and leaves out every trip that runs as planned', () => {
    const { trips, calls } = cancellationsOf(
      [trip('a', { cancelled: true }), trip('b'), trip('c', { cancelledCalls: [] })],
      none,
    )
    expect(trips.map((each) => each.key)).toEqual(['a'])
    expect(calls).toEqual([])
  })

  it('lists a trip that skips calls ahead with those calls, and none it has already passed', () => {
    const skipping = trip('b', { cancelledCalls: [1, 2, 4, 9] })
    const passedOnly = trip('c', { cancelledCalls: [1, 3] })
    const { trips, calls } = cancellationsOf([skipping, passedOnly], none)
    expect(trips).toEqual([])
    expect(calls).toEqual([{ trip: skipping, skipped: [4, 9] }])
  })

  it('lists a trip cancelled whole once, under the trips, whatever calls it marks', () => {
    const { trips, calls } = cancellationsOf(
      [trip('a', { cancelled: true, cancelledCalls: [5] })],
      none,
    )
    expect(trips.map((each) => each.key)).toEqual(['a'])
    expect(calls).toEqual([])
  })

  it('leaves out the modes the filters hide', () => {
    const train = trip('t', { mode: 'train', line: 'RE', cancelled: true })
    const bus = trip('b', { cancelled: true })
    const { trips } = cancellationsOf([train, bus], new Set(['bus']))
    expect(trips).toEqual([train])
  })

  it('orders them by mode as the Vehicles list does, then by line, then by the next call', () => {
    const later = trip('later', { line: '5C', next: [{ index: 4, stop: 's4', time: 9000 }] })
    const sooner = trip('sooner', { line: '5C', next: [{ index: 4, stop: 's4', time: 5000 }] })
    const order = cancellationsOf(
      [
        { ...later, cancelled: true },
        trip('150S', { line: '150S', cancelled: true }),
        trip('12', { line: '12', cancelled: true }),
        trip('A', { line: 'A', mode: 's-tog', cancelled: true }),
        { ...sooner, cancelled: true },
      ],
      none,
    ).trips.map((each) => each.key)
    expect(order).toEqual(['A', 'sooner', 'later', '12', '150S'])
  })
})

describe('the cancellations of the SIRI-ET recording', () => {
  // Its second minute, 09:22:00 on Saturday 31 October 2026: two 102A buses cancelled, and 13 trips
  // skipping calls ahead, the A train to Køge St. seven of them.
  const minute2 = JSON.parse(
    readFileSync(join(process.cwd(), 'recordings', 'siri-et', 'snapshots', '0002.json'), 'utf8'),
  ) as Snapshot

  it('lists the cancelled buses and every trip with a call ahead cancelled', () => {
    const { trips, calls } = cancellationsOf(minute2.trips, none)
    expect(trips.map((each) => `${each.line} ${each.headsign}`)).toEqual([
      '102A Herfølge Holmebækskolen',
      '102A Køge St.',
    ])
    expect(calls).toHaveLength(13)
    expect(calls[0]).toMatchObject({
      trip: { line: 'A', headsign: 'Køge St.' },
      skipped: [29, 30, 31, 32, 33, 34, 35],
    })
  })
})
