// The tracker's answers to the routes, each run on the runtime a caller gives, and the timetable
// files', each read through the function a caller gives: the server's routes (./routes.ts) run
// them on this instance's runtime and its timetable folder, the demo's worker (src/demo/) on its
// own, so it builds them without the server's environment and every source's adapter. Each
// carries the CDN header for its snapshot, read on the tracker's own clock, which a recording
// sets; a snapshot that can't be built at all, because the timetable can't be read, is a 503.
// Their core, `cdnAnswer` (`cdn-answer.ts`), takes any value with a next due, so another feed
// answers the same way. Each timetable version's files are kept for good.
import 'server-only'
import { Effect } from 'effect'
import { TRACKER_CACHING } from './caching.ts'
import { cdnAnswer, notFound, unavailable } from './cdn-answer.ts'
import type { RunTracker } from './layer.ts'
import {
  isBrowserFile,
  readBrowserFile,
  readManifestFile,
  type ReadTimetableFile,
} from './timetable.ts'
import type { TrackerShape } from './tracker.ts'

/** The tracker's answers, each run by `run`: this instance's runtime, or the demo's (ADR 0013). */
export function trackerAnswers(run: RunTracker) {
  /**
   * Answers with what `get` reads from the tracker, dated on the tracker's clock: under a
   * recording, the recording's moment.
   */
  const answer = <A extends { readonly nextDue: number }>(
    what: string,
    get: (tracker: TrackerShape) => Effect.Effect<A | undefined>,
  ): Promise<Response> =>
    cdnAnswer(
      what,
      () => run((tracker) => Effect.all({ value: get(tracker), now: tracker.now })),
      TRACKER_CACHING,
    )

  return {
    snapshot: () => answer('snapshot', (tracker) => tracker.getSnapshot),
    stop: (stopId: string) => answer('stop', (tracker) => tracker.getStopDepartures(stopId)),
    arrivals: (stopId: string) => answer('arrivals', (tracker) => tracker.getStopArrivals(stopId)),
    trip: (tripKey: string) => answer('trip', (tracker) => tracker.getTripDetail(tripKey)),
    disruptions: () => answer('disruptions', (tracker) => tracker.getDisruptions),
  }
}

/** A version's files never change, so anyone may keep them for good. */
const IMMUTABLE = 'public, max-age=31536000, immutable'

/** The current manifest changes with a deployment, so it is kept for a minute only. */
const BRIEFLY = 'public, max-age=60'

const json = (body: string, cacheControl: string) =>
  new Response(body, {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': cacheControl },
  })

/** The manifest from a timetable folder's files. */
export async function manifestResponse(read: ReadTimetableFile): Promise<Response> {
  try {
    return json(await readManifestFile(read), BRIEFLY)
  } catch (error) {
    return unavailable(error, 'timetable manifest')
  }
}

/** One of the files of a version the browser loads, from a timetable folder's files. */
export async function browserFileResponse(
  read: ReadTimetableFile,
  version: string,
  file: string,
): Promise<Response> {
  if (!isBrowserFile(file)) return notFound('timetable file')
  try {
    const body = await readBrowserFile(read, version, file)
    return body === undefined ? notFound('timetable version') : json(body, IMMUTABLE)
  } catch (error) {
    return unavailable(error, 'timetable file')
  }
}
