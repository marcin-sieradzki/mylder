import { expect, test } from '@playwright/test'
import { PORT } from './recording'

interface SnapshotLike {
  readonly source: unknown
  readonly fetched: number
  readonly nextDue: number
  readonly updates: { readonly kind: string; readonly fresh: boolean }
  readonly trips: readonly { readonly key: string }[]
}

test.describe('on the timetable source with SIRI-ET’s updates', () => {
  test.use({ baseURL: `http://localhost:${PORT}` })

  test('the snapshot route serves the timetable with the recorded updates, cached until the next one is due', async ({
    request,
  }) => {
    const response = await request.get('/api/snapshot')
    expect(response.status()).toBe(200)
    expect(response.headers()['cache-control']).toMatch('public, max-age=0, must-revalidate')
    const snapshot = (await response.json()) as SnapshotLike
    expect(snapshot.source).toEqual({ kind: 'timetable' })
    expect(snapshot.updates).toMatchObject({ kind: 'recording', fresh: true })
    expect(snapshot.trips.length).toBeGreaterThan(0)
    expect(snapshot.nextDue).toBeGreaterThan(snapshot.fetched)
    // The date header is the tracker's clock, the recording's, which the browser keeps.
    const date = Date.parse(response.headers()['date'])
    expect(date - snapshot.fetched).toBeGreaterThanOrEqual(-1000)
    expect(date - snapshot.fetched).toBeLessThan(60_000)
  })

  test('the stop and trip routes answer 404 for an id they don’t know', async ({ request }) => {
    expect((await request.get('/api/stops/0')).status()).toBe(404)
    expect((await request.get('/api/trips/bus.5C.none.20261031.0700')).status()).toBe(404)
  })

  test('serves no disruption route: no message is asked for', async ({ request }) => {
    expect((await request.get('/api/disruptions')).status()).toBe(404)
  })
})
