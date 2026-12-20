// The route handlers' answers, built here so the routes in `app/api/` stay one line each: the
// answers of ./route-answers.ts run on this instance's runtime, and the timetable files the
// browser loads read from the folder the tracker's timetable is read from.
import 'server-only'
import { browserFileResponse, manifestResponse, trackerAnswers } from './route-answers.ts'
import { runTracker, TIMETABLE_FROM_VARIABLE, timetableDirOf } from './runtime.ts'
import { readSource, SOURCE_VARIABLE, updatesFor } from './source.ts'
import { readUpdates, UPDATES_VARIABLE } from './updates.ts'
import { filesIn, type ReadTimetableFile } from './timetable.ts'

export { browserFileResponse, manifestResponse, trackerAnswers }

const answers = trackerAnswers(runTracker)

export const snapshotResponse = answers.snapshot

export const stopResponse = answers.stop

export const stopArrivalsResponse = answers.arrivals

export const tripResponse = answers.trip

/** The current manifest, which the map starts from before its first snapshot. */
export const timetableManifestResponse = (dir?: string): Promise<Response> =>
  manifestResponse(timetableFiles(dir))

/**
 * One of the files of a version the browser loads (`manifest`, `stops`, `patterns`, `paths` or
 * `dayProfiles`); 404 for the trips, any other name, or a version the folder doesn't hold.
 */
export const timetableFileResponse = (
  version: string,
  file: string,
  dir?: string,
): Promise<Response> => browserFileResponse(timetableFiles(dir), version, file)

/**
 * The files of the timetable folder the tracker reads, `dir` when given: the saved folder it runs
 * on (`MYLDER_TIMETABLE_FROM`, or else the recording its updates replay), or the deployed one. The
 * environment is read at each read, inside the route's try, so a setting it can't read answers
 * 503 as the tracker's routes do.
 */
const timetableFiles =
  (dir?: string): ReadTimetableFile =>
  (file) => {
    if (dir) return filesIn(dir)(file)
    readSource(process.env[SOURCE_VARIABLE])
    const from = process.env[TIMETABLE_FROM_VARIABLE]
    const { updates } = updatesFor(readUpdates(process.env[UPDATES_VARIABLE]), from)
    return filesIn(timetableDirOf(from, updates))(file)
  }
