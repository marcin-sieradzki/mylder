import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test as base, expect, type Page } from '@playwright/test'
import { E2E_PORTS } from '../scripts/ports.ts'

// The production build runs on the timetable source with SIRI-ET's updates from their recording
// (`MYLDER_UPDATES=recording:siri-et`), as production does, on the recording's timetable from its
// clock, 09:00 on Saturday 31 October 2026, with the weekday recording's aircraft
// (playwright.config.ts). Every page's clock starts at the recording's moment, as the server's
// does; a test on one of its saved minutes moves the page's clock there.

export const RECORDING = 'siri-et'

export const RECORDING_DIR = join('recordings', RECORDING)

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'))

/** The moment a recording's clock starts, from its `clock.json`. */
const startOf = (folder: string) =>
  Date.parse((readJson(join('recordings', folder, 'clock.json')) as { start: string }).start)

/** The moment the SIRI-ET recording starts, from its `clock.json`. */
export const RECORDING_START = startOf(RECORDING)

/** One of the SIRI-ET recording's saved snapshots, by its file's name. */
export const savedUpdatesSnapshot = (name: string): unknown =>
  readJson(join(RECORDING_DIR, 'snapshots', name))

/**
 * The saved minute of 09:22, whose stop, arrivals and trip answers are saved beside it
 * (`ON_SIRI_ET` in src/tracker/recording/plans.ts).
 */
export const savedMinute = () => savedUpdatesSnapshot('0002.json')

/** The aircraft are the weekday recording's, recorded on the evening of 26 October 2026. */
const AIRCRAFT_DIR = join('recordings', 'weekday', 'answers', 'aircraft')

/** The aircraft source's snapshot of each call in the weekday recording's `aircraft/`, in order. */
export const savedAircraft = (): unknown[] =>
  readdirSync(AIRCRAFT_DIR)
    .sort()
    .map((name) => readJson(join(AIRCRAFT_DIR, name)))

/**
 * Serves the aircraft snapshot of one of the recording's aircraft calls, from 0, whenever the
 * page polls, dated when it was fetched, to the second, as the server dates it.
 */
export async function serveAircraft(page: Page, call: number) {
  const snapshot = savedAircraft()[call] as { fetched: number }
  await page.route('**/api/aircraft', (route) =>
    route.fulfill({
      json: snapshot,
      headers: { date: new Date(snapshot.fetched).toUTCString(), 'cache-control': 'no-store' },
    }),
  )
}

/** The server on the SIRI-ET recording, and a second one on the same build with `MYLDER_SOURCE` unset. */
export const PORT = E2E_PORTS.recording
export const DEFAULT_PORT = E2E_PORTS.default
export const DEFAULT_URL = `http://localhost:${DEFAULT_PORT}`

/**
 * A server on the same build, on the timetable source with SIRI-ET's updates from their recording
 * and the aircraft off, which the delays' tests start and read: its table fills as the messages
 * come from its first request on.
 */
export const UPDATES = RECORDING
export const UPDATES_PORT = E2E_PORTS.updates
export const UPDATES_URL = `http://localhost:${UPDATES_PORT}`

/**
 * API only. Rejseplanen's API goes (spec #263), and with it every recording of its answers and
 * the simulation; the journeys that still need one run on the servers below, tagged `@api-only`,
 * and go with the feature they need.
 */
export const API_ONLY = { tag: '@api-only' } as const

/** API only: the weekday recording of Rejseplanen's answers, ten minutes from 07:20 on 16 June 2026. */
export const API_RECORDING = 'weekday'
export const API_START = startOf(API_RECORDING)
export const API_URL = `http://localhost:${E2E_PORTS.weekday}`

/** API only: the weekday recording's frozen snapshots, one a minute, in order. */
export const savedApiSnapshots = (): unknown[] => {
  const dir = join('recordings', API_RECORDING, 'snapshots')
  return readdirSync(dir)
    .sort()
    .map((name) => readJson(join(dir, name)))
}

/**
 * API only: a server on the weekday recording, which only the snapshot route's tests ask, so its
 * runs, and the calls it counts, are theirs alone, whatever the other tests open and when.
 */
export const SNAPSHOT_PORT = E2E_PORTS.snapshot
export const SNAPSHOT_URL = `http://localhost:${SNAPSHOT_PORT}`

/**
 * API only: a server on the crowded recording, where six trains stand at København H from 07:20
 * to 07:24 (recordings/crowded): more than its standing list shows before "Show all". It starts at
 * the weekday recording's moment, by its server's clock from its first request, so only the test
 * that asks it, once, may ask it.
 */
export const CROWDED = 'crowded'
export const CROWDED_PORT = E2E_PORTS.crowded
export const CROWDED_URL = `http://localhost:${CROWDED_PORT}`
export const CROWDED_START = startOf(CROWDED)

/** API only: a server on the simulation, which a test must choose by name. */
export const SIMULATED_PORT = E2E_PORTS.simulated
export const SIMULATED_URL = `http://localhost:${SIMULATED_PORT}`

export const test = base.extend<{ recordingStart: number }>({
  /** Where every page's clock starts: the moment of the recording its server replays. */
  recordingStart: [RECORDING_START, { option: true }],
  page: async ({ page, recordingStart }, provide) => {
    await page.clock.install({ time: recordingStart })
    await provide(page)
  },
})

export { expect }

/**
 * Serves the saved minute of 09:22 whenever the page polls, dated when it was fetched, with the
 * page's clock moved there, so every dot is where the snapshot put it.
 */
export async function serveSavedMinute(page: Page) {
  const minute = savedMinute() as { fetched: number }
  await page.clock.setSystemTime(minute.fetched)
  await page.route('**/api/snapshot', (route) =>
    route.fulfill({
      json: minute,
      headers: { date: new Date(minute.fetched).toUTCString(), 'cache-control': 'no-store' },
    }),
  )
}

const serveSaved = async (page: Page, url: string, path: string) => {
  const answer = readJson(join(RECORDING_DIR, 'answers', path))
  await page.route(url, (route) =>
    route.fulfill({ json: answer, headers: { 'cache-control': 'no-store' } }),
  )
}

/**
 * Serves a stop's answer as the stop route gave it at the saved minute of 09:22, whenever the page
 * asks for it, so its standing trips are the same whenever the test runs, whatever time the
 * server's clock has reached by then.
 */
export const serveSavedStop = (page: Page, stopId: string) =>
  serveSaved(page, `**/api/stops/${stopId}`, join('stops', `${stopId}.json`))

/** Serves a stop's arrivals as the arrivals route gave them at the saved minute of 09:22. */
export const serveSavedArrivals = (page: Page, stopId: string) =>
  serveSaved(page, `**/api/stops/${stopId}/arrivals`, join('arrivals', `${stopId}.json`))

/** Serves a trip's answer as the trip route gave it at the saved minute of 09:22. */
export const serveSavedTrip = (page: Page, key: string) =>
  serveSaved(page, `**/api/trips/${key}`, join('trips', `${key}.json`))

interface SavedStop {
  readonly id: string
  readonly name: string
  readonly lat: number
  readonly lon: number
}

/** The SIRI-ET recording's timetable's stops. */
export const savedStops = (): readonly SavedStop[] => {
  const dir = join(RECORDING_DIR, 'timetable')
  const manifest = readJson(join(dir, 'manifest.json')) as { files: { stops: string } }
  return (readJson(join(dir, manifest.files.stops)) as { stops: SavedStop[] }).stops
}
