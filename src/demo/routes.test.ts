import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { describe, expect, it } from '@effect/vitest'
import { Clock, Duration, Effect, Layer } from 'effect'
import { TestClock } from 'effect/testing'
import { Aircraft } from '../tracker/aircraft/aircraft.ts'
import type { AircraftSnapshot } from '../tracker/aircraft/snapshot.ts'
import {
  filesOnDisk,
  readJson,
  readStart,
  recordingDir,
  type RecordingFiles,
} from '../tracker/recording/layer.ts'
import type { Snapshot } from '../tracker/snapshot.ts'
import {
  demoAircraftLayer,
  demoRoutes,
  type DemoUpdates,
  type ReadTimetableFile,
} from './routes.ts'

// The demo's routes (ADR 0013, as ADR 0020 amends it): the tracker on the timetable source with
// the SIRI-ET reader over the siri-et recording's messages, on its own timetable and at its
// clock, starting again from the recording's start once its messages run out; and the weekday
// recording's planes in a loop. To stay quick, the messages are the recording's first three
// minutes, gzipped as the worker fetches them.
const updatesDir = recordingDir('siri-et')
const VERSION = '2026-11-01-6495dcc6'
const start = await readStart(updatesDir)
const fromDisk: ReadTimetableFile = (file) => readFile(join(updatesDir, 'timetable', file), 'utf8')

/** A moment on Saturday 31 October 2026, Copenhagen time (UTC+1). */
const cph = (time: string) => Date.parse(`2026-10-31T${time}+01:00`)

/** The recording's messages received before 09:03:00, and when the last of them was. */
const firstLines = gunzipSync(await readFile(join(updatesDir, 'messages.jsonl.gz')))
  .toString('utf8')
  .split('\n')
  .filter((line) => line.length > 0 && Date.parse(JSON.parse(line).receivedAt) < cph('09:03:00'))
const lastMessage = Date.parse(JSON.parse(firstLines.at(-1)!).receivedAt)
const gzipped = new Uint8Array(gzipSync(firstLines.join('\n')))
const updates: DemoUpdates = {
  folder: 'siri-et',
  start,
  messages: () => new Blob([gzipped]).stream(),
}

/**
 * The time beneath the demo's clock, which the tests move by hand: the demo's clock starts at the
 * recording's start whenever it builds a pass, and moves on with this.
 */
let wall = Date.parse('2026-12-20T12:00:00Z')
const handMoved: Layer.Layer<never> = Layer.succeed(Clock.Clock, {
  currentTimeMillisUnsafe: () => wall,
  currentTimeMillis: Effect.sync(() => wall),
  currentTimeNanosUnsafe: () => BigInt(wall) * 1_000_000n,
  currentTimeNanos: Effect.sync(() => BigInt(wall) * 1_000_000n),
  monotonicTimeNanosUnsafe: () => process.hrtime.bigint(),
  monotonicTimeNanos: Effect.sync(() => process.hrtime.bigint()),
  sleep: (duration) =>
    Effect.promise(
      () => new Promise<void>((done) => setTimeout(done, Duration.toMillis(duration))),
    ),
}) as Layer.Layer<never>
/** Moves the hand-moved time on by `ms`. */
const wait = (ms: number) => {
  wall += ms
}

/** The planes' recording. */
const dir = recordingDir('weekday')
/** The moment the planes' answers were recorded from, on a day of their own. */
const aircraftStart = await readStart(dir, 'aircraft')

const route = demoRoutes({ read: fromDisk, updates, aircraft: { dir }, beneath: handMoved })
const snapshotOf = async (ask = route) => (await (await ask('/api/snapshot')).json()) as Snapshot

/** The aircraft source's snapshot of each of the recording's aircraft answers, frozen from it. */
const answersDir = join(dir, 'answers', 'aircraft')
const saved = (await Promise.all(
  (await readdir(answersDir)).sort().map((file) => readJson(join(answersDir, file))),
)) as AircraftSnapshot[]

/** Bus 68's trip that first calls at 09:03, whose first message has it 2 min early. */
const bus68 = (snapshot: Snapshot) =>
  snapshot.trips.find(
    (trip) => trip.line === '68' && trip.state === 'estimated' && trip.delay === -120,
  )

describe("the demo's routes", () => {
  it('answer the snapshot from the timetable source, with the recording’s delays at its clock', async () => {
    const first = await route('/api/snapshot')
    expect(first.status).toBe(200)
    expect(Date.parse(first.headers.get('Date')!)).toBe(Math.floor(start / 1000) * 1000)
    const atStart = (await first.json()) as Snapshot
    expect(atStart.source).toEqual({ kind: 'timetable' })
    expect(atStart.updates.kind).toBe('recording')
    expect(atStart.timetableVersion).toBe(VERSION)
    expect(bus68(atStart)).toBeUndefined()
    // Two minutes on, bus 68's first message has come: Estimated, 2 min early
    // (src/tracker/tracker-updates.test.ts).
    wait(cph('09:02:00') - start)
    const later = await snapshotOf()
    expect(later.fetched).toBe(cph('09:02:00'))
    expect(later.updates.fresh).toBe(true)
    expect(bus68(later)).toMatchObject({ mode: 'bus', source: 'timetable', hadRealtime: true })
    expect(later.trips.some((trip) => trip.state === 'timetable-only')).toBe(true)
  })

  it('start again from the recording’s start a minute after its last message, before its feed goes quiet', async () => {
    const looping = demoRoutes({ read: fromDisk, updates, aircraft: { dir }, beneath: handMoved })
    await snapshotOf(looping)
    // The last message is read, the feed fresh.
    wait(lastMessage - start + 1000)
    const last = await snapshotOf(looping)
    expect(last.fetched).toBe(lastMessage + 1000)
    expect(last.updates.fresh).toBe(true)
    expect(bus68(last)).toBeDefined()
    // A minute after the last message, the pass still serves its own snapshot.
    wait(59_000)
    const ending = await snapshotOf(looping)
    expect(ending.fetched).toBe(lastMessage + 1000)
    // Past that minute, the next ask starts a new pass at the recording's start, on a reader
    // that has heard nothing yet.
    wait(1000)
    const again = await snapshotOf(looping)
    expect(again.fetched).toBe(start)
    expect(bus68(again)).toBeUndefined()
    wait(cph('09:02:00') - start)
    const later = await snapshotOf(looping)
    expect(later.fetched).toBe(cph('09:02:00'))
    expect(bus68(later)).toBeDefined()
  })

  it("answer a stop's departures, and 404 for a stop the timetable doesn't know", async () => {
    const network = (await (await route(`/api/timetable/${VERSION}/stops`)).json()) as {
      stops: { id: string; name: string }[]
    }
    const norreport = network.stops.find((stop) => stop.name === 'Nørreport St.')!
    const stop = await route(`/api/stops/${encodeURIComponent(norreport.id)}`)
    expect(stop.status).toBe(200)
    expect((await stop.json()) as object).toHaveProperty('departures')
    expect((await route('/api/stops/nowhere')).status).toBe(404)
  })

  it("answer a stop's arrivals, and 404 for a stop the timetable doesn't know", async () => {
    const network = (await (await route(`/api/timetable/${VERSION}/stops`)).json()) as {
      stops: { id: string; name: string }[]
    }
    const id = encodeURIComponent(network.stops.find((stop) => stop.name === 'Nørreport St.')!.id)
    const stop = await route(`/api/stops/${id}/arrivals`)
    expect(stop.status).toBe(200)
    const arrivals = (await stop.json()) as { stop: { name: string }; arrivals: unknown[] }
    expect(arrivals.stop.name).toBe('Nørreport St.')
    expect(arrivals).toHaveProperty('arrivals')
    expect((await route('/api/stops/nowhere/arrivals')).status).toBe(404)
    expect((await route(`/api/stops/${id}/departures`)).status).toBe(404)
  })

  it('answer the disruption list', async () => {
    const response = await route('/api/disruptions')
    expect(response.status).toBe(200)
    expect((await response.json()) as object).toHaveProperty('messages')
  })

  it("answer an opened trip's calls, and 404 for a trip the timetable doesn't know", async () => {
    const { trips } = await snapshotOf()
    const trip = await route(`/api/trips/${encodeURIComponent(trips[0].key)}`)
    expect(trip.status).toBe(200)
    expect(((await trip.json()) as { calls: unknown[] }).calls.length).toBeGreaterThan(1)
    expect((await route('/api/trips/nowhere')).status).toBe(404)
  })

  it("answer the current manifest and its version's files, never the trips", async () => {
    const manifest = (await (await route('/api/timetable')).json()) as { version: string }
    expect(manifest.version).toBe(VERSION)
    for (const file of ['manifest', 'stops', 'patterns', 'paths', 'dayProfiles']) {
      expect((await route(`/api/timetable/${VERSION}/${file}`)).status).toBe(200)
    }
    expect((await route(`/api/timetable/${VERSION}/trips`)).status).toBe(404)
    expect((await route('/api/timetable/2020-01-01-00000000/stops')).status).toBe(404)
  })

  it('answer the planes from the recording, as the aircraft source keeps its first answer', async () => {
    const response = await route('/api/aircraft')
    expect(response.status).toBe(200)
    expect(Date.parse(response.headers.get('Date')!)).toBe(Math.floor(wall / 1000) * 1000)
    const snapshot = (await response.json()) as AircraftSnapshot
    expect(snapshot.provider).toBe('recording')
    expect(snapshot.aircraft).toEqual(saved[0].aircraft)
    expect(snapshot.aircraft.length).toBeGreaterThan(0)
  })

  it.effect(
    'replay the planes in a loop, each pass as fresh as the first: no age carries over',
    () =>
      Effect.gen(function* () {
        const aircraft = yield* Aircraft
        const calls = saved.length
        const PASS = calls * 10_000
        const served: AircraftSnapshot[] = []
        // A poll at each next due, for two passes and the start of a third.
        for (let call = 0; call < 2 * calls + 1; call++) {
          yield* TestClock.setTime(aircraftStart + call * 10_000)
          served.push((yield* aircraft.getSnapshot)!)
        }
        expect(served.slice(0, calls)).toEqual(saved)
        const later = (snapshot: AircraftSnapshot, by: number): AircraftSnapshot => ({
          ...snapshot,
          fetched: snapshot.fetched + by,
          nextDue: snapshot.nextDue + by,
          lastAnswer: snapshot.lastAnswer! + by,
        })
        expect(served.slice(calls, 2 * calls)).toEqual(saved.map((each) => later(each, PASS)))
        expect(served[2 * calls]).toEqual(later(saved[0], 2 * PASS))
      }).pipe(Effect.provide(demoAircraftLayer({ dir }))),
  )

  it('answer 503 while the planes’ recording cannot be read, and read it again on the next ask', async () => {
    let malformed = true
    // The first aircraft file is a failure no recording can hold, until it is put right.
    const files: RecordingFiles = {
      list: filesOnDisk.list,
      read: async (path) =>
        malformed && path.endsWith('0001.json') ? { status: 'down' } : filesOnDisk.read(path),
    }
    const flaky = demoRoutes({ read: fromDisk, updates, aircraft: { dir, files } })
    const failed = await flaky('/api/aircraft')
    expect(failed.status).toBe(503)
    malformed = false
    const answered = await flaky('/api/aircraft')
    expect(answered.status).toBe(200)
    expect(((await answered.json()) as AircraftSnapshot).aircraft).toEqual(saved[0].aircraft)
  })

  it('answer 404 for any other path', async () => {
    expect((await route('/api/nothing')).status).toBe(404)
    expect((await route('/elsewhere')).status).toBe(404)
  })

  it('answer a path with a broken escape as not found', async () => {
    expect((await route('/api/stops/%E0%A4%A')).status).toBe(404)
  })

  it('answer 503 while the timetable cannot be read, and try again on the next ask', async () => {
    let fail = true
    const flaky = demoRoutes({
      read: (file) => (fail ? Promise.reject(new Error('offline')) : fromDisk(file)),
      updates,
      aircraft: { dir },
    })
    const failed = await flaky('/api/snapshot')
    expect(failed.status).toBe(503)
    expect(failed.headers.get('Retry-After')).toBe('30')
    expect((await flaky('/api/timetable')).status).toBe(503)
    expect((await flaky(`/api/timetable/${VERSION}/trips`)).status).toBe(404)
    fail = false
    expect((await flaky('/api/timetable')).status).toBe(200)
    expect((await flaky('/api/snapshot')).status).toBe(200)
  })
})
