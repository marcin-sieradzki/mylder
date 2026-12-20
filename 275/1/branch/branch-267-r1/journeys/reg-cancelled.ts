import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// stop-panel and vehicle-detail: SIRI-ET's cancellations after 09:21:15.
export default async ({ page, step, expect }: Journey) => {
  await expect.poll(async () => (await (await page.request.get('/api/snapshot')).json()).fetched > Date.parse('2026-10-31T08:21:15Z'), { timeout: 400_000, intervals: [10_000] }).toBe(true)
  await page.goto('/en?stop=5344')
  const deps = page.getByRole('list', { name: 'Departures' })
  await expect(deps).toBeVisible({ timeout: 20_000 })
  await expect(deps.getByRole('listitem').filter({ hasText: '102A' }).filter({ hasText: 'Køge St.' }).filter({ hasText: '09:40' })).toContainText('Cancelled')
  await step('fændediget 102A cancelled')
  await page.goto('/en?trip=bus.68.bb4e5908a5.20261031.0916')
  const stops = page.getByRole('list', { name: 'Stops' })
  await expect(stops).toBeVisible({ timeout: 20_000 })
  await expect(stops.getByRole('listitem').filter({ hasText: 'Otto Mønsteds Plads (Rysensteensgade)' })).toContainText('Cancelled')
  await step('bus 68 skipped stop cancelled')
  await page.goto('/en?tab=disruptions')
  await step('disruptions tab')
}
