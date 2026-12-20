import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
import { api, save } from './lib.ts'

// TRIP_KEY names the bus, so main and the branch open the same trip.
export default async ({ page, step, expect }: Journey) => {
  const snap = await api(page, '/api/snapshot')
  const key = process.env.TRIP_KEY!
  const trip = snap.trips.find((t: { key: string }) => t.key === key)
  if (!trip) throw new Error(`precondition: ${key} not in the snapshot`)
  expect(trip.state).toBe('estimated')
  const answer = await api(page, `/api/trips/${key}`)
  await page.goto(`/en?trip=${key}`)
  const panel = page.getByRole('dialog', { name: new RegExp(`to ${trip.headsign.replace(/[().]/g, '\\$&')}`) })
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('list', { name: 'Stops' }).getByRole('listitem').first()).toBeVisible()
  await step('estimated trip open')
  const n = Math.round(Math.abs(trip.delay) / 60)
  await expect(panel).toContainText('Estimated')
  if (trip.delay > 0) {
    await expect(panel).toContainText(`Estimated from passed stops and the timetable, delay +${n} min; not GPS`)
    await expect(panel).toContainText(`${n} min late`)
  } else if (trip.delay < 0) {
    await expect(panel).toContainText(`${n} min early`)
  }
  await expect(panel).toContainText(/Timetable and Rejseplanen's delays\s· updated \d\d:\d\d:\d\d/)
  await expect(panel).not.toContainText(/placed|No live positions yet/)
  await expect(panel.getByRole('list', { name: 'Stops' })).toContainText('~')
  await save(import.meta.url, 'trip', panel)
  await page.evaluate((a) => console.log('answer-calls ' + JSON.stringify(a).length), answer)
  await page.goto(`/da?trip=${key}`)
  const da = page.getByRole('dialog').filter({ hasText: /Køreplan og Rejseplanens forsinkelser\s· opdateret/ })
  await expect(da).toBeVisible()
  await step('estimated trip in Danish')
  await save(import.meta.url, 'trip-da', da)
}
