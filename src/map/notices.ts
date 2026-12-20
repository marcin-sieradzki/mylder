// The page notices (docs/screens.md, "Page notices"): read from the live snapshot and how the
// browser's own polls are going, as codes and moments; the screen writes the words. None hangs on
// the clock, so they are read again only when the live snapshot store changes, and keep the same
// list until a notice does. Beside them, whether the snapshot may be out of date, which the clock
// decides (./ticking.ts).
import 'client-only'
import { useSyncExternalStore } from 'react'
import type { IsoDate } from '../timetable/format.ts'
import type { Snapshot } from '../tracker/index.ts'
import { liveSnapshot, type LiveSnapshot, type SnapshotStore } from './live.ts'
import { tickingStore, type TickingStore } from './ticking.ts'

/** One notice, top to bottom in the order the page shows them. */
export type PageNotice =
  /**
   * The browser's own polls fail: since when, on the server's clock, and when the server built the
   * last snapshot the dots move on, if the page has seen one.
   */
  | { readonly kind: 'disconnected'; readonly since: number; readonly lastData?: number }
  /** The prepared timetable has under 7 days of service left, or none: its last covered day. */
  | { readonly kind: 'timetable'; readonly last: IsoDate; readonly ended: boolean }

/** The notices, top to bottom. */
export type PageNotices = readonly PageNotice[]

const NONE: PageNotices = []

/** Disconnected, at once, while the browser's own polls fail. */
function disconnectedNotice({ failingSince, clockOffset = 0, lastFetched }: LiveSnapshot) {
  if (failingSince === undefined) return undefined
  return {
    kind: 'disconnected',
    since: failingSince + clockOffset,
    ...(lastFetched === undefined ? {} : { lastData: lastFetched }),
  } satisfies PageNotice
}

/**
 * The timetable notice, while the snapshot says its timetable is running out, with the last day
 * its window covers and whether that day is over.
 */
function timetableNotice({ timetableRunningOut, status }: Snapshot) {
  if (!timetableRunningOut) return undefined
  const { last, daysLeft } = status.timetable
  return { kind: 'timetable', last, ended: daysLeft === 0 } satisfies PageNotice
}

/** The notices `live` gives. */
export function noticesOf(live: LiveSnapshot): PageNotices {
  const { snapshot } = live
  const list = [disconnectedNotice(live), snapshot && timetableNotice(snapshot)].filter(
    (notice) => notice !== undefined,
  )
  return list.length === 0 ? NONE : list
}

/** Two notices alike: each is one flat record of codes and moments. */
const sameNotice = (a: PageNotice, b: PageNotice) => {
  const [these, those] = [a, b] as Record<string, unknown>[]
  const keys = Object.keys(these)
  return keys.length === Object.keys(those).length && keys.every((key) => these[key] === those[key])
}

const same = (a: PageNotices, b: PageNotices) =>
  a.length === b.length && a.every((notice, i) => sameNotice(notice, b[i]))

/** The page notices of the live snapshot store's latest state. */
export interface PageNoticesStore {
  /** The notices now; the same list until a notice changes. */
  get(): PageNotices
  /** Calls back whenever the live snapshot store changes; returns the function that stops it. */
  subscribe(onChange: () => void): () => void
}

/** The notices of the snapshots `live` holds, read again only when `live` changes. */
export function pageNoticesStore(live: SnapshotStore = liveSnapshot): PageNoticesStore {
  let seen = live.get()
  let value = noticesOf(seen)
  return {
    get() {
      const state = live.get()
      if (state === seen) return value
      seen = state
      const fresh = noticesOf(state)
      if (!same(fresh, value)) value = fresh
      return value
    },
    subscribe: (onChange) => live.subscribe(onChange),
  }
}

/** The page's one store of notices, from the page's live snapshot. */
export const pageNotices = pageNoticesStore()

/**
 * How long past its poll interval the snapshot may be before the Updated line says so: the
 * browser asks for the next one up to 4 s after it is due, and again 5 s later while the server's
 * isn't new yet (poll.ts), so the line doesn't blink at every poll.
 */
export const OUT_OF_DATE_GRACE = 10_000

/**
 * Whether the snapshot `live` holds may be out of date at `now` (docs/screens.md, "Source
 * lines"): older than its poll interval, by the server's clock. While the page is Disconnected its
 * page notice says so instead.
 */
export function outOfDateAt(live: LiveSnapshot, now: number): boolean {
  const { snapshot, failingSince } = live
  if (!snapshot || failingSince !== undefined) return false
  return now - snapshot.fetched > snapshot.pollInterval * 1000 + OUT_OF_DATE_GRACE
}

/** Whether the snapshot may be out of date now, ticking by the server's clock. */
export const outOfDate: TickingStore<boolean> = tickingStore(outOfDateAt, Object.is, liveSnapshot)

/** Whether the snapshot may be out of date now, for the Updated line. */
export function useOutOfDate(store: TickingStore<boolean> = outOfDate): boolean {
  return useSyncExternalStore(store.subscribe, store.get, () => false)
}

/** The page notices now, for a component: it renders again when one changes. */
export function usePageNotices(store: PageNoticesStore = pageNotices): PageNotices {
  return useSyncExternalStore(store.subscribe, store.get, () => NONE)
}
