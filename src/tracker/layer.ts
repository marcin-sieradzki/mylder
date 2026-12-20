// The tracker's layers composed on the `HttpClient` a caller gives: the store, the timetable, the
// update feed and the tracker. Apart from ./runtime.ts, which picks each source's client and builds
// this instance's runtime from the environment, so the demo's worker (src/demo/) builds the tracker
// without bundling every source's adapter.
import 'server-only'
import { Effect, Layer, type ManagedRuntime } from 'effect'
import * as Http from './http.ts'
import * as Rejseplanen from './rejseplanen/client.ts'
import { CpuClock, processCpu } from './report.ts'
import { snapshotSourceOf, type Source } from './source-kind.ts'
import { memoryLayer, type Store } from './store.ts'
import type { Timetable } from './timetable.ts'
import {
  clientSettings,
  layer as trackerServiceLayer,
  TimetableService,
  Tracker,
  TrackerConfig,
  type PositionMode,
  type TrackerSettings,
  type TrackerShape,
} from './tracker.ts'
import { feedLayer, type ListenerAddress, type RecordedMessages, type Updates } from './updates.ts'

export const DEFAULT_POSITION_MODE: PositionMode = 'alternating'

/** Each source keeps its own state, so a simulated call never touches a live counter. */
export function keyPrefixOf(source: Source): string {
  const { kind, name } = snapshotSourceOf(source)
  return name ? `mylder:${kind}:${name}` : `mylder:${kind}`
}

export interface TrackerLayerOptions {
  readonly timetable: Timetable
  readonly source: Source
  readonly positionMode?: PositionMode
  /** The `HttpClient` the API answers through; the source's own when left out. */
  readonly http?: Layer.Layer<Http.HttpClient.HttpClient>
  readonly key?: string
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

/**
 * The tracker on the `HttpClient` given, which no source's adapter stands in for: the demo's
 * worker builds it so, with the timetable source's, and so bundles no other source's.
 */
export function trackerLayerOn(
  options: TrackerLayerOptions & { readonly http: Layer.Layer<Http.HttpClient.HttpClient> },
): Layer.Layer<Tracker | Store> {
  const settings: TrackerSettings = {
    source: options.source,
    positionMode: options.positionMode ?? DEFAULT_POSITION_MODE,
    keyPrefix: keyPrefixOf(options.source),
  }
  const client = Rejseplanen.layer(clientSettings(settings, options.timetable, options.key)).pipe(
    Layer.provide(options.http),
  )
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
  return trackerServiceLayer.pipe(
    Layer.provide(client),
    Layer.provide(feed),
    Layer.provideMerge(base),
  )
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
