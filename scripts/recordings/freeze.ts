// Saves the tracker's runs in `recordings/` from their plans (src/tracker/recording/plans.ts), the
// saved snapshots screen tests use: `npm run recordings`. A timetable source's plan rewrites its
// folder whole: its fixture timetable prepared into `timetable/`, `clock.json`, the moment
// `MYLDER_TIMETABLE_FROM` starts the timetable source at, the tracker's snapshot of every minute
// in `snapshots/`, and in `answers/` the stop answers the plan saves. A SIRI-ET recording's plan
// runs the timetable source with updates from its messages, and only its snapshots and answers are
// saved. An aircraft recording's `aircraft/` folder is kept as it is, and the aircraft snapshot of
// each of its calls saved in `answers/aircraft/`.
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Effect } from 'effect'
import { callFile, recordingDir, type RecordingClock } from '../../src/tracker/recording/layer.ts'
import {
  aircraftFile,
  onTimetable,
  replayAircraft,
  savedAnswers,
  withUpdates,
  type Served,
} from '../../src/tracker/recording/freeze.ts'
import {
  AIRCRAFT_RECORDINGS,
  TIMETABLE_PLANS,
  UPDATES_PLANS,
  type TimetablePlan,
} from '../../src/tracker/recording/plans.ts'
import { loadTimetable, type Timetable } from '../../src/tracker/timetable.ts'
import { prepareTimetable } from '../timetable/prepare.ts'
import { fixtureDir, fixtureHash } from '../timetable/testing.ts'

const writeJson = async (path: string, value: unknown) => {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`)
}

/** Empties a plan's folder and prepares its fixture timetable in it. */
async function emptied(name: string, fixture = 'gtfs'): Promise<Timetable> {
  const dir = recordingDir(name)
  await rm(dir, { recursive: true, force: true })
  await prepareTimetable({
    gtfs: fixtureDir(fixture),
    out: join(dir, 'timetable'),
    sourceHash: await fixtureHash(fixture),
    preparedDate: '2026-06-02',
    log: () => {},
  })
  return loadTimetable(join(dir, 'timetable'))
}

/** Saves what the routes served over a plan: its snapshots and route answers. */
async function saveServed(
  plan: Pick<TimetablePlan, 'name' | 'answers'>,
  timetable: Timetable,
  { snapshots }: Served,
): Promise<string> {
  const dir = recordingDir(plan.name)
  const answers = savedAnswers(plan, timetable, snapshots)
  for (const [i, snapshot] of snapshots.entries()) {
    await writeJson(join(dir, 'snapshots', callFile(i)), snapshot)
  }
  for (const [file, answer] of answers) await writeJson(join(dir, file), answer)
  return `${snapshots.length} snapshots` + (answers.size ? `, ${answers.size} route answers` : '')
}

const only = process.argv.slice(2)
const chosen = (name: string) => only.length === 0 || only.includes(name)

for (const plan of TIMETABLE_PLANS.filter((each) => chosen(each.name))) {
  const timetable = await emptied(plan.name, plan.fixture)
  const served = await Effect.runPromise(onTimetable(plan, timetable))
  const clock: RecordingClock = { start: new Date(plan.start).toISOString() }
  await writeJson(join(recordingDir(plan.name), 'clock.json'), clock)
  const saved = await saveServed(plan, timetable, served)
  console.log(`recordings/${plan.name}: no calls on the timetable source, ${saved}`)
}

for (const plan of UPDATES_PLANS.filter((each) => chosen(each.name))) {
  // The folder's messages, timetable and clock are recorded: only what the routes served is new.
  const dir = recordingDir(plan.name)
  for (const served of ['snapshots', 'answers']) {
    await rm(join(dir, served), { recursive: true, force: true })
  }
  const timetable = await loadTimetable(join(dir, 'timetable'))
  const saved = await saveServed(plan, timetable, await Effect.runPromise(withUpdates(plan, timetable)))
  console.log(`recordings/${plan.name}: the timetable source with its SIRI-ET updates, ${saved}`)
}

for (const name of AIRCRAFT_RECORDINGS.filter(chosen)) {
  // The folder's answers are recorded: only the aircraft snapshots saved beside them are new.
  const dir = recordingDir(name)
  await rm(join(dir, aircraftFile('')), { recursive: true, force: true })
  const aircraft = await Effect.runPromise(replayAircraft(dir))
  for (const [i, snapshot] of aircraft.entries()) {
    await writeJson(join(dir, aircraftFile(callFile(i))), snapshot)
  }
  console.log(`recordings/${name}: ${aircraft.length} aircraft snapshots`)
}
