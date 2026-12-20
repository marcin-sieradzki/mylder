// The tracker's layers composed: the store, the timetable, the update feed and the tracker. Apart
// from ./runtime.ts, which builds this instance's runtime from the environment, so the demo's
// worker (src/demo/) builds the tracker without reading it.
import 'server-only'
import { Effect, Layer, type ManagedRuntime } from 'effect'
import * as Http from './http.ts'
import { CpuClock, processCpu } from './report.ts'
import { memoryLayer, type Store } from './store.ts'
import type { Timetable } from './timetable.ts'
import {
  layer as trackerServiceLayer,
  TimetableService,
  Tracker,
  TrackerConfig,
  type TrackerSettings,
  type TrackerShape,
} from './tracker.ts'
import { feedLayer, type ListenerAddress, type RecordedMessages, type Updates } from './updates.ts'

/** What the store's keys are kept under. */
export const KEY_PREFIX = 'mylder:timetable'

export interface TrackerLayerOptions {
  readonly timetable: Timetable
  /** The CPU clock runs measure themselves by; the process's own when left out. */
  readonly cpu?: Layer.Layer<CpuClock>
  /** Where updates come from (`MYLDER_UPDATES`); off when left out. */
  readonly updates?: Updates
  /**
   * A recording's messages, when updates come from one, read some other way than from its folder
   * in `recordings/`, as the demo's worker fetches them.
   */
  readonly messages?: () => Promise<RecordedMessages>
  /** Where `siri` fetches the listener's table (`MYLDER_UPDATES_URL`, `MYLDER_UPDATES_TOKEN`). */
  readonly listener?: ListenerAddress
  /** The `HttpClient` the listener's table is fetched through; the real network when left out. */
  readonly updatesHttp?: Layer.Layer<Http.HttpClient.HttpClient>
  /** The store; in memory when left out, as it is wherever no Redis URL is set. */
  readonly store?: Layer.Layer<Store>
}

/** The tracker with all it needs: the store in memory unless given, the timetable, the updates. */
export function trackerLayer(options: TrackerLayerOptions): Layer.Layer<Tracker | Store> {
  const settings: TrackerSettings = { keyPrefix: KEY_PREFIX }
  const base = Layer.mergeAll(
    options.store ?? memoryLayer,
    Layer.succeed(TimetableService, options.timetable),
    Layer.succeed(TrackerConfig, settings),
    options.cpu ?? processCpu,
  )
  const feed = feedLayer(
    options.updates ?? { kind: 'off' },
    options.listener,
    options.messages,
  ).pipe(Layer.provide(options.updatesHttp ?? Http.fetchLayer))
  return trackerServiceLayer.pipe(Layer.provide(feed), Layer.provideMerge(base))
}

/** Runs one use of the tracker, as a plain promise. */
export type RunTracker = <A>(use: (tracker: TrackerShape) => Effect.Effect<A>) => Promise<A>

/** Runs one use of the tracker on the runtime `built` gives, once it is built. */
export const runOn =
  (built: () => Promise<ManagedRuntime.ManagedRuntime<Tracker | Store, never>>): RunTracker =>
  async (use) =>
    (await built()).runPromise(
      Effect.gen(function* () {
        return yield* use(yield* Tracker)
      }),
    )
