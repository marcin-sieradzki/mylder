// The demo's routes (ADR 0013, as ADR 0020 amends it): the server's tracker on the timetable
// source with the SIRI-ET reader over a recording's messages, built from that recording's
// timetable files and at its clock, started again from the recording's start once its messages
// run out; and the aircraft source on a recording bundled with the demo, answering each route the
// page asks for by its path with the server's own answers: the same bodies, date header, 404s and
// 503s.
import { Clock, Effect, Layer, type ManagedRuntime } from 'effect'
import { boxOf, stopsFileOf } from '../siri-et/box.ts'
import { streamedReplay } from '../siri-et/replay.ts'
import type { Aircraft } from '../tracker/aircraft/aircraft.ts'
import { aircraftAnswers } from '../tracker/aircraft/routes.ts'
import { aircraftLayer, runAircraftOn } from '../tracker/aircraft/runtime.ts'
import { RECORDED_AIRCRAFT } from '../tracker/aircraft/source.ts'
import { notFound } from '../tracker/cdn-answer.ts'
import * as RecordedHttpClient from '../tracker/recording/layer.ts'
import type { RecordingFiles } from '../tracker/recording/layer.ts'
import { startingAt } from '../tracker/recording/clock.ts'
import { remember, rememberRuntime } from '../tracker/remember.ts'
import { CpuClock } from '../tracker/report.ts'
import { browserFileResponse, manifestResponse, trackerAnswers } from '../tracker/route-answers.ts'
import { runOn, trackerLayerOn } from '../tracker/layer.ts'
import { refusingLayer } from '../tracker/source-kind.ts'
import type { Store } from '../tracker/store.ts'
import { readTimetable, type ReadTimetableFile } from '../tracker/timetable.ts'
import type { Tracker } from '../tracker/tracker.ts'

export type { ReadTimetableFile }

/**
 * The recording whose aircraft answers the demo replays: its folder, and how its files are read.
 */
export interface DemoRecording {
  readonly dir: string
  /** From disk unless given; the worker's are bundled with it. */
  readonly files?: RecordingFiles
}

/** The SIRI-ET recording whose messages the demo's tracker reads (recordings/siri-et/README.md). */
export interface DemoUpdates {
  /** Its folder's name, which the snapshot's updates are named by. */
  readonly folder: string
  /** Its clock's start (`clock.json`), where each pass starts. */
  readonly start: number
  /** Its `messages.jsonl.gz`, opened again for each pass. */
  readonly messages: () => ReadableStream<BufferSource> | Promise<ReadableStream<BufferSource>>
}

export interface DemoSettings {
  /** Reads the recording's timetable, whose day its messages are about. */
  readonly read: ReadTimetableFile
  readonly updates: DemoUpdates
  readonly aircraft: DemoRecording
  /**
   * Layers beneath the tracker and the aircraft, such as a clock the tests move by hand; the
   * tracker's clock starts at the recording's start above it.
   */
  readonly beneath?: Layer.Layer<never>
}

/**
 * How long a pass runs on after the recording's last message before the next starts: a run or
 * two, well inside the 5 minutes after which the feed would read as quiet (docs/data-states.md).
 */
export const PASS_TAIL = 60_000

/**
 * The demo's aircraft source: the recording's aircraft answers in call order, one a call, as the
 * server replays them, but starting again from the first once they run out, so the planes never
 * stop. Each answer's aircraft carry the ages they had when it was recorded, counted from the
 * snapshot's fetch on the demo's clock, so every pass is as fresh as the first (docs/aircraft.md).
 */
export const demoAircraftLayer = ({ dir, files }: DemoRecording): Layer.Layer<Aircraft> =>
  aircraftLayer({
    source: { kind: 'recording', folder: 'demo' },
    http: RecordedHttpClient.layer(RECORDED_AIRCRAFT, dir, { files, whenDone: 'loop' }),
  })

// The worker does nothing but run the tracker, so its time passing stands in for CPU time.
const workerCpu = Layer.succeed(
  CpuClock,
  Effect.sync(() => performance.now()),
)

/** A path's segments after the first slash, or none when one isn't a valid escape. */
function segmentsOf(path: string): string[] | undefined {
  try {
    return new URL(path, 'http://mylder').pathname.split('/').slice(1).map(decodeURIComponent)
  } catch {
    return undefined
  }
}

/**
 * The demo's routes, answering a path such as `/api/snapshot`, `/api/stops/<id>` or
 * `/api/stops/<id>/arrivals`.
 */
export function demoRoutes({
  read: readFolder,
  updates,
  aircraft,
  beneath = Layer.empty,
}: DemoSettings) {
  // The manifest is read once, so the tracker and the network's files hold the same version for
  // the page's life, as the deployment it opened on; a read that fails is tried again.
  const manifest = remember(() => readFolder('manifest.json'))
  const read: ReadTimetableFile = (file) =>
    file === 'manifest.json' ? manifest() : readFolder(file)

  // The timetable and the reader's box, read once and kept for every pass.
  const timetable = remember(() => readTimetable(read))
  const box = remember(async () => {
    const parsed: unknown = JSON.parse(await manifest())
    return boxOf(parsed, JSON.parse(await read(stopsFileOf(parsed))))
  })

  // A pass: the tracker's runtime on a fresh store and reader, at a clock that reads the
  // recording's start when it is built, built at the first ask; a build that fails, such as on a
  // dropped connection, is forgotten, so the next ask tries again, as the server's runtime does.
  const pass = () => {
    const replay = streamedReplay(updates.messages)
    const runtime = rememberRuntime(async () => {
      const [built, inside] = await Promise.all([timetable(), box()])
      return trackerLayerOn({
        timetable: built,
        source: { kind: 'timetable' },
        http: refusingLayer(),
        updates: { kind: 'recording', folder: updates.folder },
        messages: async () => ({ box: inside, due: replay.due }),
        cpu: workerCpu,
      }).pipe(Layer.provideMerge(startingAt(updates.start).pipe(Layer.provide(beneath))))
    })
    return { replay, runtime }
  }
  let current = pass()

  /**
   * The pass to answer from: the current one, or a new one once the current has read the
   * recording's last message and run `PASS_TAIL` past it, the old one's runtime let go.
   */
  async function passed(): Promise<ManagedRuntime.ManagedRuntime<Tracker | Store, never>> {
    const asked = current
    const runtime = await asked.runtime()
    if (asked !== current) return current.runtime()
    const last = asked.replay.ended()
    if (last === undefined) return runtime
    if ((await runtime.runPromise(Clock.currentTimeMillis)) <= last + PASS_TAIL) return runtime
    if (asked === current) {
      current = pass()
      void runtime.dispose()
    }
    return current.runtime()
  }

  const answers = trackerAnswers(runOn(passed))

  // The aircraft's runtime, apart from the tracker's, as on the server: a timetable that can't be
  // read never stops the planes, and a recording that can't be is read again on the next ask.
  const planes = aircraftAnswers(
    runAircraftOn(
      rememberRuntime(async () => demoAircraftLayer(aircraft).pipe(Layer.provideMerge(beneath))),
    ),
  )

  return async function route(path: string): Promise<Response> {
    const [api, name, ...rest] = segmentsOf(path) ?? []
    if (api !== 'api') return notFound('route')
    if (name === 'snapshot' && rest.length === 0) return answers.snapshot()
    if (name === 'disruptions' && rest.length === 0) return answers.disruptions()
    if (name === 'stops' && rest.length === 1) return answers.stop(rest[0])
    if (name === 'stops' && rest.length === 2 && rest[1] === 'arrivals')
      return answers.arrivals(rest[0])
    if (name === 'trips' && rest.length === 1) return answers.trip(rest[0])
    if (name === 'aircraft' && rest.length === 0) return planes.snapshot()
    // The network's files come straight from the folder, so the map draws its lines without
    // waiting for the tracker's timetable.
    if (name === 'timetable' && rest.length === 0) return manifestResponse(read)
    if (name === 'timetable' && rest.length === 2)
      return browserFileResponse(read, rest[0], rest[1])
    return notFound('route')
  }
}
