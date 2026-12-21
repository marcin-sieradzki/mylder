import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from '@effect/vitest'
import { Cause, Clock, Effect, Exit, Fiber, Layer } from 'effect'
import { TestClock } from 'effect/testing'
import * as Http from '../http'
import { loadTimetable } from '../timetable'
import { sharedStartingAt, startingAt } from './clock'
import { aircraftFile, onTimetable, replayAircraft, savedAnswers, withUpdates } from './freeze'
import {
  bundledFiles,
  callFile,
  layer,
  readCalls,
  readJson,
  readRecorded,
  isCallFile,
  readStart,
  recordedClient,
  recordingDir,
  RECORDINGS_DIR,
  type Recorded,
  type RecordedApi,
} from './layer'
import {
  AIRCRAFT_RECORDINGS,
  ENDING_TIMETABLE,
  ON_SIRI_ET,
  ON_TIMETABLE,
  TIMETABLE_PLANS,
} from './plans'

/** Every file under a folder, by its path. */
async function filesUnder(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true })
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
}

/** An answer's status and body, as the tests compare them. */
const statusAndText = ({ status, text }: Http.Answer) => ({ status, text })

/** A call to one of a made-up API's folders through a client, as its status and body. */
const callWith = (client: Http.HttpClient.HttpClient, folder: string) =>
  Http.getText(client, `https://api.example/${folder}`, {}).pipe(
    Effect.map(statusAndText),
    Effect.orDie,
  )

/** A recording folder made for one test, holding `files` by their paths, removed after it. */
async function madeRecording<A>(
  files: Record<string, unknown>,
  within: (dir: string) => Promise<A>,
): Promise<A> {
  const dir = await mkdtemp(join(tmpdir(), 'recording-'))
  try {
    for (const [path, content] of Object.entries(files)) {
      await mkdir(join(dir, path, '..'), { recursive: true })
      await writeFile(join(dir, path), JSON.stringify(content))
    }
    return await within(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

describe('a frozen recording', () => {
  it.effect(
    'runs the timetable source’s plan again into the snapshots and route answers saved for it',
    () =>
      Effect.gen(function* () {
        const plan = ON_TIMETABLE
        const dir = recordingDir(plan.name)
        const recorded = yield* Effect.promise(() => loadTimetable(join(dir, 'timetable')))
        const { snapshots } = yield* onTimetable(plan, recorded)
        const saved = (path: (file: string) => string) =>
          Effect.promise(() =>
            Promise.all(snapshots.map((_, i) => readJson(join(dir, path(callFile(i)))))),
          )
        expect(snapshots).toHaveLength(plan.minutes)
        expect(JSON.parse(JSON.stringify(snapshots))).toEqual(
          yield* saved((file) => join('snapshots', file)),
        )
        const answers = savedAnswers(plan, recorded, snapshots)
        expect([...answers.keys()]).toEqual([
          'answers/stops/27532.json',
          'answers/stops/54307.json',
          'answers/stops/8600683.json',
          'answers/stops/8603313.json',
          'answers/stops/48645.json',
          'answers/arrivals/27532.json',
          'answers/arrivals/8603313.json',
          'answers/arrivals/8600683.json',
          'answers/arrivals/48645.json',
          'answers/trips/s-tog.A.0bc307e3eb.20260616.0707.json',
          'answers/trips/bus.5C.32331e0e20.20260616.0707.json',
          'answers/trips/metro.M1.7f21f99145.20260616.0707.json',
          'answers/trips/bus.991.7ce514fd98.20260616.0730.json',
        ])
        for (const [file, answer] of answers) {
          const kept = yield* Effect.promise(() => readJson(join(dir, file)))
          expect(JSON.parse(JSON.stringify(answer))).toEqual(kept)
          expect(answer?.source).toEqual({ kind: 'timetable' })
        }
        // What the screens get: every trip Timetable only, and
        // by the last minute a bus Waiting at Orientkaj St.
        for (const snapshot of snapshots) {
          expect(snapshot.source).toEqual({ kind: 'timetable' })
          expect(new Set(snapshot.trips.map((trip) => trip.state))).toEqual(
            new Set(['timetable-only']),
          )
        }
        expect(snapshots.at(-1)!.trips.filter((trip) => trip.waiting)).not.toEqual([])
      }),
  )

  it.effect.each(TIMETABLE_PLANS.map((plan) => [plan.name, plan] as const))(
    'saves %s’s start as its clock, for MYLDER_TIMETABLE_FROM, and its snapshots as the plan runs',
    ([, plan]) =>
      Effect.gen(function* () {
        const dir = recordingDir(plan.name)
        const clock = yield* Effect.promise(() => readJson(join(dir, 'clock.json')))
        expect(clock).toEqual({ start: new Date(plan.start).toISOString() })
        const recorded = yield* Effect.promise(() => loadTimetable(join(dir, 'timetable')))
        const { snapshots } = yield* onTimetable(plan, recorded)
        const saved = yield* Effect.promise(() =>
          Promise.all(snapshots.map((_, i) => readJson(join(dir, 'snapshots', callFile(i))))),
        )
        expect(JSON.parse(JSON.stringify(snapshots))).toEqual(saved)
      }),
  )

  it.effect(
    'runs the timetable source with the SIRI-ET recording’s updates into the snapshots saved for it',
    () =>
      Effect.gen(function* () {
        const plan = ON_SIRI_ET
        const dir = recordingDir(plan.name)
        const recorded = yield* Effect.promise(() => loadTimetable(join(dir, 'timetable')))
        const { snapshots } = yield* withUpdates(plan, recorded)
        const saved = yield* Effect.promise(() =>
          Promise.all(snapshots.map((_, i) => readJson(join(dir, 'snapshots', callFile(i))))),
        )
        expect(snapshots).toHaveLength(plan.minutes)
        expect(JSON.parse(JSON.stringify(snapshots))).toEqual(saved)
        // What the screens get: Estimated trips beside Timetable only ones, from a fresh feed, and
        // bus 102A of 09:04 cancelled whole by the second minute.
        for (const snapshot of snapshots) {
          expect(snapshot).toMatchObject({
            source: { kind: 'timetable' },
            updates: { kind: 'recording', fresh: true },
          })
          expect(new Set(snapshot.trips.map((trip) => trip.state))).toEqual(
            new Set(['estimated', 'timetable-only']),
          )
        }
        const bus102A = (snapshot: (typeof snapshots)[number]) =>
          snapshot.trips.find(
            (trip) => trip.key.startsWith('bus.102A.') && trip.key.endsWith('.0904'),
          )
        expect(bus102A(snapshots[0])?.cancelled).toBeUndefined()
        expect(bus102A(snapshots[1])?.cancelled).toBe(true)
        // And the stop and trip answers of 09:22, each saying when its delays were last updated.
        const answers = savedAnswers(plan, recorded, snapshots)
        expect(answers.size).toBe(7)
        for (const [file, answer] of answers) {
          const kept = yield* Effect.promise(() => readJson(join(dir, file)))
          expect(JSON.parse(JSON.stringify(answer))).toEqual(kept)
          expect(answer?.source).toMatchObject({
            kind: 'timetable',
            delaysUpdated: expect.any(Number),
          })
        }
      }),
    // It replays the SIRI-ET recording's messages, which can pass 5 s while the whole suite runs.
    30_000,
  )

  it.effect('saves the timetable source in its timetable’s last week, the notice’s moment', () =>
    Effect.gen(function* () {
      const dir = recordingDir(ENDING_TIMETABLE.name)
      const recorded = yield* Effect.promise(() => loadTimetable(join(dir, 'timetable')))
      const { snapshots } = yield* onTimetable(ENDING_TIMETABLE, recorded)
      for (const snapshot of snapshots) {
        expect(snapshot).toMatchObject({ source: { kind: 'timetable' }, timetableRunningOut: true })
        expect(snapshot.trips).not.toEqual([])
      }
    }),
  )

  it.effect.each(AIRCRAFT_RECORDINGS.map((name) => [name] as const))(
    'replays %s’s aircraft folder into the aircraft snapshots saved beside it',
    ([name]) =>
      Effect.gen(function* () {
        const dir = recordingDir(name)
        const snapshots = yield* replayAircraft(dir)
        const saved = yield* Effect.promise(() =>
          Promise.all(snapshots.map((_, i) => readJson(join(dir, aircraftFile(callFile(i)))))),
        )
        expect(snapshots.length).toBeGreaterThanOrEqual(12)
        expect(JSON.parse(JSON.stringify(snapshots))).toEqual(saved)
        // An evening over Copenhagen from one receiver's reach: a handful of planes at a time,
        // and every data state somewhere in the three minutes.
        for (const snapshot of snapshots) expect(snapshot.aircraft.length).toBeGreaterThanOrEqual(5)
        const states = new Set(
          snapshots.flatMap(({ aircraft }) => aircraft.map((each) => each.state)),
        )
        expect([...states].sort()).toEqual(['ageing', 'estimated', 'live', 'no-signal'])
      }),
  )

  it('carries no key in any file', async () => {
    const files = await filesUnder(RECORDINGS_DIR)
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      const text = await readFile(file, 'utf8')
      expect({ file, key: /accessId=|api_key=/.test(text) }).toEqual({ file, key: false })
    }
  })

  it('shows what the aircraft snapshot drops in every weekday aircraft answer', async () => {
    interface Answered {
      hex: string
      lat: number
      lon: number
      type?: string
    }
    const dir = join(recordingDir('weekday'), 'aircraft')
    const files = (await readdir(dir)).filter(isCallFile).sort()
    expect(files.length).toBeGreaterThanOrEqual(12)
    for (const file of files) {
      // Real answers: the planes east of the box, over Øresund and Malmö, and the transponders
      // on Kastrup's apron. PIA, LADD and rough positions are the route tests' hand-made cases.
      const { ac } = (await readJson(join(dir, file))) as { ac: Answered[] }
      expect(ac.some((each) => each.lon > 12.7)).toBe(true)
      expect(ac.some((each) => each.type === 'adsb_icao_nt')).toBe(true)
    }
  })
})

describe('the recorded layer', () => {
  /** A made-up API with two kinds of call, each named by its path's first part. */
  const twoKinds: RecordedApi = {
    folders: ['positions', 'details'],
    folderOf: (url) => ['positions', 'details'].find((folder) => url.pathname === `/${folder}`),
    unknown: (request) => Http.text(request, 400, 'Unknown'),
  }
  const answer = (n: number): Recorded => ({ answer: { n } })

  it.effect("answers each folder's calls in order, then repeats the last", () =>
    Effect.gen(function* () {
      const client = recordedClient(
        twoKinds,
        new Map([
          ['positions', [answer(1), answer(2)]],
          ['details', [answer(9)]],
        ]),
      )
      const bodies = []
      for (const folder of ['positions', 'details', 'positions', 'positions']) {
        bodies.push(JSON.parse((yield* callWith(client, folder)).text))
      }
      expect(bodies).toEqual([{ n: 1 }, { n: 9 }, { n: 2 }, { n: 2 }])
    }),
  )

  it.effect("starts each folder's calls again from the first once none are left, looping", () =>
    Effect.gen(function* () {
      const client = recordedClient(
        twoKinds,
        new Map([
          ['positions', [answer(1), answer(2)]],
          ['details', [answer(9)]],
        ]),
        'loop',
      )
      const bodies = []
      for (const folder of ['positions', 'details', 'positions', 'positions', 'details']) {
        bodies.push(JSON.parse((yield* callWith(client, folder)).text))
      }
      expect(bodies).toEqual([{ n: 1 }, { n: 9 }, { n: 2 }, { n: 1 }, { n: 9 }])
    }),
  )

  it.effect(
    'answers a failure file with its status and body, and a folder it lacks its own way',
    () =>
      Effect.gen(function* () {
        const client = recordedClient(
          twoKinds,
          new Map<string, Recorded[]>([
            ['positions', [{ status: 503 }]],
            ['details', [{ status: 401, body: { errorCode: 'API_AUTH' } }]],
          ]),
        )
        expect(yield* callWith(client, 'positions')).toEqual({ status: 503, text: '' })
        const refused = yield* callWith(client, 'details')
        expect(refused.status).toBe(401)
        expect(JSON.parse(refused.text)).toEqual({ errorCode: 'API_AUTH' })
        expect(yield* callWith(client, 'boards')).toEqual({ status: 400, text: 'Unknown' })
      }),
  )

  it.effect('hangs a timeout file past any client timeout, then answers 504', () =>
    Effect.gen(function* () {
      const client = recordedClient(twoKinds, new Map([['positions', [{ timeout: true }]]]))
      const fiber = yield* Effect.forkChild(callWith(client, 'positions'))
      yield* Effect.yieldNow
      yield* TestClock.adjust('10 seconds')
      expect(fiber.pollUnsafe()).toBeUndefined()
      yield* TestClock.adjust('30 seconds')
      expect((yield* Fiber.join(fiber)).status).toBe(504)
    }),
  )

  it('refuses a file shaped like a failure that isn\u2019t one', () => {
    expect(readRecorded({ status: 503 })).toEqual({ status: 503 })
    expect(readRecorded({ status: 429, headers: { 'retry-after': '60' } })).toEqual({
      status: 429,
      headers: { 'retry-after': '60' },
    })
    expect(readRecorded({ timeout: true })).toEqual({ timeout: true })
    expect(() => readRecorded({ status: '503' })).toThrow('Not a recorded failure')
    expect(() => readRecorded({ timeout: false })).toThrow('Not a recorded failure')
    expect(() => readRecorded({ status: 429, headers: { 'retry-after': 60 } })).toThrow(
      'Not a recorded failure',
    )
  })

  it('keeps a recording inside the recordings folder', () => {
    expect(() => recordingDir('../public')).toThrow('lowercase letters, digits and dashes')
    expect(() => recordingDir('Weekday')).toThrow('lowercase letters, digits and dashes')
  })
})

describe('the recorded layer for another API', () => {
  /** A made-up API with one kind of call, named by how its path starts. */
  const radar: RecordedApi = {
    folders: ['aircraft'],
    folderOf: (url) => (url.pathname.startsWith('/v2/point/') ? 'aircraft' : undefined),
    unknown: (request) => Http.text(request, 404, 'Not Found'),
  }

  const call = (path: string) =>
    Effect.gen(function* () {
      const client = yield* Http.HttpClient.HttpClient
      return yield* Http.getText(client, `https://radar.example${path}`, {}).pipe(
        Effect.map(statusAndText),
        Effect.orDie,
      )
    })

  it.effect(
    'replays its folder in call order, failures too, and answers an unknown call its own way',
    () =>
      Effect.gen(function* () {
        const dir = yield* Effect.acquireRelease(
          Effect.promise(() => mkdtemp(join(tmpdir(), 'recording-'))),
          (made) => Effect.promise(() => rm(made, { recursive: true, force: true })),
        )
        const write = (path: string, content: unknown) =>
          Effect.promise(async () => {
            await mkdir(join(dir, path, '..'), { recursive: true })
            await writeFile(join(dir, path), JSON.stringify(content))
          })
        yield* write('aircraft/0001.json', { ac: [{ hex: 'a' }] })
        yield* write('aircraft/0002.json', { status: 503 })
        yield* write('aircraft/0003.json', { ac: [{ hex: 'c' }] })
        // Another API's folder in the same recording is none of this one's.
        yield* write('positions/0001.json', { positions: [] })
        const answers = yield* Effect.gen(function* () {
          const made = []
          for (let i = 0; i < 4; i++) made.push(yield* call('/v2/point/55.75/12.38/25'))
          made.push(yield* call('/positions'))
          return made
        }).pipe(Effect.provide(layer(radar, dir)))
        expect(answers).toEqual([
          { status: 200, text: JSON.stringify({ ac: [{ hex: 'a' }] }) },
          { status: 503, text: '' },
          { status: 200, text: JSON.stringify({ ac: [{ hex: 'c' }] }) },
          { status: 200, text: JSON.stringify({ ac: [{ hex: 'c' }] }) },
          { status: 404, text: 'Not Found' },
        ])
      }).pipe(Effect.scoped),
  )

  it.effect('fails loudly when its URL rule names a folder it does not list', () =>
    Effect.gen(function* () {
      const misnamed: RecordedApi = { ...radar, folderOf: () => 'planes' }
      const exit = yield* Effect.exit(
        call('/v2/point/55.75/12.38/25').pipe(
          Effect.provideService(Http.HttpClient.HttpClient, recordedClient(misnamed, new Map())),
        ),
      )
      expect(Exit.isFailure(exit) && Cause.pretty(exit.cause)).toContain(
        'files /v2/point/55.75/12.38/25 under planes, which is not one of its folders: aircraft',
      )
    }),
  )

  it("fails loudly when a folder can't be read, and reads a missing one as no calls", async () => {
    // A file where the folder should be.
    await madeRecording({ aircraft: { ac: [] } }, async (dir) => {
      await expect(readCalls(radar, dir)).rejects.toThrow('ENOTDIR')
    })
    await madeRecording({}, async (dir) => {
      expect(await readCalls(radar, dir)).toEqual(new Map())
    })
  })

  it('reads only the call files in a folder, not the clock its answers were recorded on', async () => {
    await madeRecording(
      {
        'aircraft/0001.json': { now: 1, ac: [] },
        'aircraft/clock.json': { start: '2026-10-26T18:53:13.500Z' },
      },
      async (dir) => {
        expect(await readCalls(radar, dir)).toEqual(
          new Map([['aircraft', [{ answer: { now: 1, ac: [] } }]]]),
        )
      },
    )
  })

  it('reads a recording bundled by its files’ paths as it reads one from its folder', async () => {
    const dir = '../../recordings/bundled'
    const bundle = {
      [`${dir}/aircraft/0002.json`]: { now: 2, ac: [] },
      [`${dir}/aircraft/0001.json`]: { status: 503 },
      [`${dir}/aircraft/notes.txt`]: 'not a call',
      [`${dir}/aircraft/clock.json`]: { start: '2026-10-26T18:53:13.500Z' },
      [`${dir}/clock.json`]: { start: '2026-06-16T05:20:00.000Z' },
    }
    expect(await readCalls(radar, dir, bundledFiles(bundle))).toEqual(
      new Map([['aircraft', [{ status: 503 }, { answer: { now: 2, ac: [] } }]]]),
    )
    expect(await readCalls(radar, '../../recordings/elsewhere', bundledFiles(bundle))).toEqual(
      new Map(),
    )
  })
})

describe("a recording's clock", () => {
  it.effect('reads the same in every runtime under the recording, whenever each was built', () =>
    Effect.gen(function* () {
      // A moment of its own: the offset is the process's, kept from the first runtime built.
      const start = Date.UTC(2026, 5, 16, 5, 21)
      yield* TestClock.setTime(1_000)
      const tracker = yield* Layer.build(sharedStartingAt(start))
      yield* TestClock.adjust('3 minutes')
      const aircraft = yield* Layer.build(sharedStartingAt(start))
      const now = (built: typeof tracker) => Effect.provide(Clock.currentTimeMillis, built)
      expect([yield* now(tracker), yield* now(aircraft)]).toEqual([
        start + 180_000,
        start + 180_000,
      ])
    }).pipe(Effect.scoped),
  )

  it.effect('reads each start’s own time in runtimes under recordings that start apart', () =>
    Effect.gen(function* () {
      // The transit answers and the aircraft answers, recorded on two days.
      const transit = Date.UTC(2026, 5, 16, 5, 22)
      const aircraft = Date.UTC(2026, 9, 26, 18, 53, 13, 500)
      yield* TestClock.setTime(1_000)
      const tracker = yield* Layer.build(sharedStartingAt(transit))
      yield* TestClock.adjust('3 minutes')
      const overhead = yield* Layer.build(sharedStartingAt(aircraft))
      yield* TestClock.adjust('1 minute')
      const again = yield* Layer.build(sharedStartingAt(transit))
      const now = (built: typeof tracker) => Effect.provide(Clock.currentTimeMillis, built)
      expect([yield* now(tracker), yield* now(overhead), yield* now(again)]).toEqual([
        transit + 240_000,
        aircraft + 60_000,
        transit + 240_000,
      ])
    }).pipe(Effect.scoped),
  )

  it('starts the aircraft answers at their own folder’s moment, or else the recording’s', async () => {
    const recording = { 'clock.json': { start: '2026-06-16T05:20:00.000Z' } }
    await madeRecording(
      { ...recording, 'aircraft/clock.json': { start: '2026-10-26T18:53:13.500Z' } },
      async (dir) => {
        expect(await readStart(dir)).toBe(Date.UTC(2026, 5, 16, 5, 20))
        expect(await readStart(dir, 'aircraft')).toBe(Date.UTC(2026, 9, 26, 18, 53, 13, 500))
      },
    )
    await madeRecording(recording, async (dir) => {
      expect(await readStart(dir, 'aircraft')).toBe(Date.UTC(2026, 5, 16, 5, 20))
    })
  })

  it.effect('starts at the recording’s moment and runs on with the clock beneath', () =>
    Effect.gen(function* () {
      const start = Date.UTC(2026, 5, 16, 5, 20)
      yield* TestClock.setTime(1_000)
      const recorded = yield* Layer.build(startingAt(start))
      const now = Effect.provide(Clock.currentTimeMillis, recorded)
      expect(yield* now).toBe(start)
      yield* TestClock.adjust('5 minutes')
      expect(yield* now).toBe(start + 300_000)
    }).pipe(Effect.scoped),
  )
})
