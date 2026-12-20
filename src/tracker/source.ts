// The settings that say where the tracker's timetable and updates come from (docs/testing-seams.md,
// "The switches"), read at request time: `MYLDER_SOURCE`, which names the timetable source, the
// only one (ADR 0020), and fails loudly on anything else; `MYLDER_TIMETABLE_FROM`, a saved folder
// in `recordings/` to run it on; and how `MYLDER_UPDATES` sits with them.
import 'server-only'
import { UPDATES_VARIABLE, updatesSetting, type Updates } from './updates.ts'

/** The variable that names the source. */
export const SOURCE_VARIABLE = 'MYLDER_SOURCE'

/**
 * Reads `MYLDER_SOURCE`: `timetable`, or unset or empty, which read the same. Anything else, such
 * as a source Mylder no longer has, is a mistake worth stopping for.
 */
export function readSource(value: string | undefined): 'timetable' {
  const setting = value?.trim() ?? ''
  if (setting === '' || setting === 'timetable') return 'timetable'
  throw new Error(`${SOURCE_VARIABLE}="${setting}" is not timetable, the only source`)
}

/**
 * The saved folder in `recordings/` the timetable source runs on, its timetable and its clock:
 * `from` (`MYLDER_TIMETABLE_FROM`), or else the recording its updates replay
 * (`MYLDER_UPDATES=recording:<folder>`), so that recording's messages come at its own clock, on its
 * own timetable; none for the deployed timetable at the real time.
 */
export function savedFolderOf(from: string | undefined, updates?: Updates): string | undefined {
  return from?.trim() || (updates?.kind === 'recording' ? updates.folder : undefined)
}

/**
 * The updates the tracker runs with (`MYLDER_UPDATES`, ./updates.ts), and a warning to log when
 * the switch is set but ignored: a recording's messages are due by its clock, so with
 * `MYLDER_TIMETABLE_FROM` naming another folder all of them would be due at once, or none.
 */
export function updatesFor(
  updates: Updates,
  from?: string,
): { readonly updates: Updates; readonly warning?: string } {
  if (updates.kind !== 'recording' || savedFolderOf(from, updates) === updates.folder) {
    return { updates }
  }
  return {
    updates: { kind: 'off' },
    warning: `${UPDATES_VARIABLE}=${updatesSetting(updates)} is ignored under MYLDER_TIMETABLE_FROM=${from?.trim()}, which runs at its own clock, not recordings/${updates.folder}'s`,
  }
}
