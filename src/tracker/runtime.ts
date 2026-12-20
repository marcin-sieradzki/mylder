// The tracker's runtime: its layers composed once per instance, from the settings read at the
// first request (docs/testing-seams.md, "The switches"), so one build serves every run.
import 'server-only'
import { Effect, Layer, Logger, type ManagedRuntime } from 'effect'
import { join } from 'node:path'
import {
  KEY_PREFIX,
  runOn,
  trackerLayer,
  type RunTracker,
  type TrackerLayerOptions,
} from './layer.ts'
import { sharedStartingAt } from './recording/clock.ts'
import { readStart, recordingDir } from './recording/layer.ts'
import { rememberRuntime } from './remember.ts'
import { readSource, savedFolderOf, SOURCE_VARIABLE, updatesFor } from './source.ts'
import type { Store } from './store.ts'
import { loadTimetable, TIMETABLE_DIR } from './timetable.ts'
import { readListener, readUpdates, UPDATES_VARIABLE, type Updates } from './updates.ts'
import type { Tracker } from './tracker.ts'

/**
 * The variable that runs the timetable source on a saved folder in `recordings/`, its timetable
 * and its clock, so the verifier can drive a moment such as a timetable's last week again.
 * Production never sets it.
 */
export const TIMETABLE_FROM_VARIABLE = 'MYLDER_TIMETABLE_FROM'

/**
 * Where the timetable lives: in the saved folder the tracker runs on (`from`,
 * `MYLDER_TIMETABLE_FROM`, or the recording its updates replay), else the deployed one.
 */
export function timetableDirOf(from?: string, updates?: Updates): string {
  const folder = savedFolderOf(from, updates)
  return folder ? join(recordingDir(folder), 'timetable') : TIMETABLE_DIR
}

type Environment = Readonly<Record<string, string | undefined>>

/**
 * The tracker as the environment sets it up. A saved folder brings its own timetable and its
 * clock, which starts at the folder's moment, as the aircraft's does (docs/testing-seams.md,
 * "The switches").
 */
export async function environmentLayer(
  env: Environment = process.env,
): Promise<Layer.Layer<Tracker | Store>> {
  readSource(env[SOURCE_VARIABLE])
  const from = env[TIMETABLE_FROM_VARIABLE]
  const { updates, warning } = updatesFor(readUpdates(env[UPDATES_VARIABLE]), from)
  const warned = warning ? Layer.effectDiscard(Effect.logWarning(warning)) : Layer.empty
  const listener = readListener(env)
  const folder = savedFolderOf(from, updates)
  if (folder) {
    // The folder's clock, or a saved moment's of the recording its updates replay.
    const moment =
      updates.kind === 'recording' && folder === updates.folder ? updates.moment : undefined
    const clockDir =
      moment === undefined ? recordingDir(folder) : join(recordingDir(folder), moment)
    const [timetable, start] = await Promise.all([
      loadTimetable(join(recordingDir(folder), 'timetable')),
      readStart(clockDir),
    ])
    // Provided beneath the tracker, so whatever it starts while it is built runs on recorded time.
    return trackerLayer({ timetable, updates, listener }).pipe(
      Layer.merge(warned),
      Layer.provideMerge(sharedStartingAt(start)),
    )
  }
  const timetable = await loadTimetable(TIMETABLE_DIR)
  return trackerLayer({ timetable, updates, listener }).pipe(Layer.merge(warned))
}

/**
 * This instance's runtime, built once at the first request from the environment, which is read
 * then rather than at build time (docs/testing-seams.md, "The switches"). A failed build, such as
 * a timetable that can't be read, is forgotten, so the next request tries again.
 */
export const trackerRuntime: () => Promise<ManagedRuntime.ManagedRuntime<Tracker | Store, never>> =
  rememberRuntime(() =>
    // One JSON line per log, which the host's log search reads field by field.
    environmentLayer().then((layer) =>
      layer.pipe(Layer.provideMerge(Logger.layer([Logger.consoleJson]))),
    ),
  )

export { KEY_PREFIX, runOn, trackerLayer, type RunTracker, type TrackerLayerOptions }

/** Runs one use of the tracker on this instance's runtime, as a plain promise. */
export const runTracker: RunTracker = runOn(trackerRuntime)
