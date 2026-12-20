// A source as the tracker runs it and as the snapshot names it, and the timetable source's
// client, which refuses every request: what the tracker itself and the demo's worker need of the
// sources, apart from ./source.ts, which reads `MYLDER_SOURCE` and builds every source's client,
// so the worker bundles no other source's adapter.
import 'server-only'
import { Effect, type Layer } from 'effect'
import * as Http from './http.ts'
import type { Snapshot } from './snapshot.ts'

/**
 * A source as the tracker runs it, with the scenario or recording it needs. What a rider is told
 * about each is `describeSource`'s (src/domain/source.ts); ./source.ts alone tells them apart, to
 * read the variable, build each one's API and name it in the snapshot.
 */
export type Source =
  /** The timetable alone: no call of any kind, every trip Timetable only. */
  | { readonly kind: 'timetable' }
  | { readonly kind: 'simulated'; readonly scenario: string }
  | { readonly kind: 'recording'; readonly folder: string }
  | { readonly kind: 'rejseplanen' }

/**
 * The timetable source's API: none. Every request is a bug, so it logs an error naming the source
 * and dies, failing the request it came from rather than falling back to the timetable unseen.
 */
const refusing: Http.HttpClient.HttpClient = Http.client((_request, url) => {
  const service = url.pathname.split('/').at(-1)
  const message = `MYLDER_SOURCE=timetable makes no calls, yet a call to ${service} reached its API; it is refused`
  return Effect.logError(message).pipe(Effect.andThen(Effect.die(new Error(message))))
})

/** The timetable source's `HttpClient`, which refuses every request. */
export const refusingLayer = (): Layer.Layer<Http.HttpClient.HttpClient> => Http.layer(refusing)

/** A source as the snapshot names it: its kind, and the scenario or recording it runs. */
export function snapshotSourceOf(source: Source): Snapshot['source'] {
  switch (source.kind) {
    case 'simulated':
      return { kind: source.kind, name: source.scenario }
    case 'recording':
      return { kind: source.kind, name: source.folder }
    case 'timetable':
    case 'rejseplanen':
      return { kind: source.kind }
  }
}
