// The route handlers' answers, built here so the routes in `app/api/` stay one line each: the
// answers of ./route-answers.ts run on this instance's runtime, and the timetable files the
// browser loads read from the folder the tracker's timetable is read from.
import 'server-only'
import { browserFileResponse, manifestResponse, trackerAnswers } from './route-answers.ts'
import { runTracker, TIMETABLE_FROM_VARIABLE, timetableDirOf } from './runtime.ts'
import { readSource, updatesFor, type Source } from './source.ts'
import { readUpdates, UPDATES_VARIABLE } from './updates.ts'
import { filesIn, type ReadTimetableFile } from './timetable.ts'

export { browserFileResponse, manifestResponse, trackerAnswers }

const answers = trackerAnswers(runTracker)

export const snapshotResponse = answers.snapshot

export const stopResponse = answers.stop

export const stopArrivalsResponse = answers.arrivals

export const tripResponse = answers.trip

export const disruptionsResponse = answers.disruptions

/**
 * The source the environment names, read at request time as the tracker's is; one it can't read
 * throws, inside each route's try so it answers 503 as the tracker's routes do.
 */
const environmentSource = (): Source => readSource(process.env.MYLDER_SOURCE)

/** The current manifest, which the map starts from before its first snapshot. */
export const timetableManifestResponse = (source?: Source): Promise<Response> =>
  manifestResponse(sourceFiles(source))

/**
 * One of the files of a version the browser loads (`manifest`, `stops`, `patterns`, `paths` or
 * `dayProfiles`); 404 for the trips, any other name, or a version the folder doesn't hold.
 */
export const timetableFileResponse = (
  version: string,
  file: string,
  source?: Source,
): Promise<Response> => browserFileResponse(sourceFiles(source), version, file)

/**
 * The files of a source's timetable folder: a recording's own, the saved folder the timetable
 * source runs on (`MYLDER_TIMETABLE_FROM`, or else the recording its updates replay), or the
 * deployed one. The source is read at each read, inside the route's try.
 */
const sourceFiles =
  (source?: Source): ReadTimetableFile =>
  (file) => {
    const running = source ?? environmentSource()
    const from = process.env[TIMETABLE_FROM_VARIABLE]
    const { updates } = updatesFor(running, readUpdates(process.env[UPDATES_VARIABLE]), from)
    return filesIn(timetableDirOf(running, from, updates))(file)
  }
