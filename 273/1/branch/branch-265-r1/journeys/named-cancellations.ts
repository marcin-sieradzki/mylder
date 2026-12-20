import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// The stops and trips the branch's feature files name for updates:siri-et exist there:
// Fændediget's 102A of 09:22 and Otto Mønsteds Plads' two 68s read Cancelled, bus 68 to Lyngby St. skips that stop, 102A is not drawn.
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated /)).toBeVisible({ timeout: 30000 })
  await expect.poll(async () => {
    const s = await (await page.request.get('/api/snapshot')).json()
    return s.fetched > Date.parse('2026-10-31T08:21:15Z') && s.trips.some((t: any) => t.key === 'bus.102A.5c72f1b7d1.20261031.0922' && t.cancelled)
  }, { timeout: 900000, intervals: [15000] }).toBe(true)
  await page.reload()
  await expect(page.getByRole('banner').getByText(/^Updated /)).toBeVisible({ timeout: 30000 })
  await expect(async () => {
    const s = await (await page.request.get('/api/snapshot')).json()
    expect(Number(await page.locator('[data-vehicles]').getAttribute('data-vehicles'))).toBe(s.trips.filter((t: any) => !t.cancelled).length)
  }).toPass({ timeout: 30000 })
  await step('past 09:21:15, cancelled 102A left out of the count')
  await page.goto('/en?stop=5344')
  const f = page.getByRole('dialog', { name: 'Fændediget' })
  await expect(f).toBeVisible({ timeout: 20000 })
  const row = f.getByRole('list', { name: 'Departures' }).getByRole('listitem').filter({ hasText: '102A' }).filter({ hasText: 'Køge St.' }).filter({ hasText: '09:40' })
  await expect(row.first()).toContainText('Cancelled')
  await step('Fændediget 102A cancelled')
  await page.goto('/en?stop=30090')
  const o = page.getByRole('dialog', { name: /Otto Mønsteds Plads/ })
  await expect(o).toBeVisible({ timeout: 20000 })
  const items = o.getByRole('list', { name: 'Departures' }).getByRole('listitem')
  await expect(items.filter({ hasText: 'Lyngby St. (Jernbanepladsen)' }).filter({ hasText: '09:32' }).first()).toContainText('Cancelled')
  await expect(items.filter({ hasText: 'Kigkurren (Sturlasgade)' }).filter({ hasText: '09:38' }).first()).toContainText('Cancelled')
  await step('Otto Mønsteds Plads 68s cancelled')
  await page.goto('/en?trip=bus.68.bb4e5908a5.20261031.0916')
  const t = page.getByRole('dialog', { name: /to Lyngby St/ })
  await expect(t).toBeVisible({ timeout: 20000 })
  const stop = t.getByRole('list', { name: 'Stops' }).getByRole('listitem').filter({ hasText: 'Otto Mønsteds Plads (Rysensteensgade)' })
  await expect(stop).toContainText('Cancelled')
  await expect(stop).toHaveAttribute('data-cancelled', /.*/)
  await step('bus 68 skips Otto Mønsteds Plads')
}
