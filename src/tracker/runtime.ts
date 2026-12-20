// The tracker's runtime: its layers composed once per instance, from the settings read at the
// first request (docs/testing-seams.md, "The switch"), so one build serves every source.
import 'server-only'
import { Effect, Layer, Logger, type ManagedRuntime, Schema } from 'effect'
import { join } from 'node:path'
import {
  DEFAULT_POSITION_MODE,
  keyPrefixOf,
  runOn,
  trackerLayerOn,
  type RunTracker,
  type TrackerLayerOptions,
} from './layer.ts'
import { sharedStartingAt } from './recording/clock.ts'
import { readStart, recordingDir } from './recording/layer.ts'
import { rememberRuntime } from './remember.ts'
import { PositionMode as PositionModeSchema } from './snapshot.ts'
import {
  apiLayer,
  KEY_VARIABLE,
  readSource,
  savedFolderOf,
  type Source,
  updatesFor,
} from './source.ts'
import type { Store } from './store.ts'
import { loadTimetable, TIMETABLE_DIR } from './timetable.ts'
import { readListener, readUpdates, UPDATES_VARIABLE, type Updates } from './updates.ts'
import type { PositionMode, Tracker } from './tracker.ts'

/** The variable that picks the position mode; alternating until the first day with the key (#35). */
export const POSITION_MODE_VARIABLE = 'MYLDER_POSITION_MODE'

const isPositionMode = Schema.is(PositionModeSchema)

export function readPositionMode(value: string | undefined): PositionMode {
  const setting = value?.trim() || DEFAULT_POSITION_MODE
  if (isPositionMode(setting)) return setting
  throw new Error(
    `${POSITION_MODE_VARIABLE}="${setting}" is none of ${PositionModeSchema.literals.join(', ')}`,
  )
}

/** The tracker with all it needs: the store in memory, the timetable, the source's client. */
export function trackerLayer(options: TrackerLayerOptions): Layer.Layer<Tracker | Store> {
  return trackerLayerOn({
    ...options,
    http:
      options.http ??
      apiLayer({ source: options.source, timetable: options.timetable, key: options.key }),
  })
}

/**
 * The variable that runs the timetable source on a saved folder in `recordings/`, its timetable
 * and its clock, so the verifier can drive a moment such as a timetable's last week again. Only
 * the timetable source reads it; production never sets it.
 */
export const TIMETABLE_FROM_VARIABLE = 'MYLDER_TIMETABLE_FROM'

/**
 * Where a source's timetable lives: a recording brings its own, as does the timetable source
 * run on a saved folder (`from`, `MYLDER_TIMETABLE_FROM`); the rest use the deployed one.
 */
export function timetableDirOf(source: Source, from?: string, updates?: Updates): string {
  const folder = savedFolderOf(source, from, updates)
  return folder ? join(recordingDir(folder), 'timetable') : TIMETABLE_DIR
}

type Environment = Readonly<Record<string, string | undefined>>

/**
 * The tracker as the environment sets it up. A recording brings its own timetable and its clock,
 * which starts at the recording's moment, as the aircraft's does, and so does the timetable source
 * run on a saved folder (docs/testing-seams.md, "The switch").
 */
export async function environmentLayer(
  env: Environment = process.env,
): Promise<Layer.Layer<Tracker | Store>> {
  const source = readSource(env.MYLDER_SOURCE)
  const positionMode = readPositionMode(env[POSITION_MODE_VARIABLE])
  const from = env[TIMETABLE_FROM_VARIABLE]
  const { updates, warning } = updatesFor(source, readUpdates(env[UPDATES_VARIABLE]), from)
  const warned = warning ? Layer.effectDiscard(Effect.logWarning(warning)) : Layer.empty
  const listener = readListener(env)
  const folder = savedFolderOf(source, from, updates)
  if (folder) {
    // The recording's clock, or a saved moment's of the one its updates replay.
    const moment =
      updates.kind === 'recording' && folder === updates.folder ? updates.moment : undefined
    const clockDir =
      moment === undefined ? recordingDir(folder) : join(recordingDir(folder), moment)
    const [timetable, start] = await Promise.all([
      loadTimetable(join(recordingDir(folder), 'timetable')),
      readStart(clockDir),
    ])
    // Provided beneath the tracker, so whatever it starts while it is built runs on recorded time.
    return trackerLayer({ timetable, source, positionMode, updates, listener }).pipe(
      Layer.merge(warned),
      Layer.provideMerge(sharedStartingAt(start)),
    )
  }
  const timetable = await loadTimetable(TIMETABLE_DIR)
  return trackerLayer({
    timetable,
    source,
    positionMode,
    key: env[KEY_VARIABLE],
    updates,
    listener,
  }).pipe(Layer.merge(warned))
}

/**
 * This instance's runtime, built once at the first request from the environment, which is read
 * then rather than at build time (docs/testing-seams.md, "The switch"). A failed build, such as a
 * timetable that can't be read, is forgotten, so the next request tries again.
 */
export const trackerRuntime: () => Promise<ManagedRuntime.ManagedRuntime<Tracker | Store, never>> =
  rememberRuntime(() =>
    // One JSON line per log, which the host's log search reads field by field.
    environmentLayer().then((layer) =>
      layer.pipe(Layer.provideMerge(Logger.layer([Logger.consoleJson]))),
    ),
  )

export {
  DEFAULT_POSITION_MODE,
  keyPrefixOf,
  runOn,
  trackerLayerOn,
  type RunTracker,
  type TrackerLayerOptions,
}

/** Runs one use of the tracker on this instance's runtime, as a plain promise. */
export const runTracker: RunTracker = runOn(trackerRuntime)
