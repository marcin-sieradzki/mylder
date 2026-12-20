import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// Regression stop-panel "With SIRI-ET's delays": cancelled rows at Fændediget and Otto Mønsteds Plads.
const FROM = Date.UTC(2026, 9, 31, 8, 21, 15)
export default async ({ page, step, expect }: Journey) => {
  await expect.poll(async () => (await (await page.request.get('/api/snapshot')).json()).fetched > FROM, { timeout: 25 * 60_000, intervals: [10_000] }).toBe(true)
  await page.goto('/en?stop=30090')
  const p = page.getByRole('dialog', { name: /Otto Mønsteds Plads/ })
  const deps = p.getByRole('list', { name: 'Departures' })
  await expect(deps.getByRole('listitem').first()).toBeVisible({ timeout: 60_000 })
  console.log('30090:\n' + (await deps.innerText()))
  await expect(deps.getByRole('listitem').filter({ hasText: 'Kigkurren (Sturlasgade)' }).filter({ hasText: 'Cancelled' }).first()).toBeVisible()
  await expect(p).toContainText(/Timetable and Rejseplanen.s delays\W+updated \d\d:\d\d:\d\d/)
  await step('otto mønsteds plads cancelled 68 kigkurren')
  await page.goto('/en?stop=5344')
  const f = page.getByRole('dialog', { name: /Fændediget/ })
  const fd = f.getByRole('list', { name: 'Departures' })
  await expect(fd.getByRole('listitem').first()).toBeVisible({ timeout: 60_000 })
  console.log('5344:\n' + (await fd.innerText()))
  await expect(fd.getByRole('listitem').filter({ hasText: '102A' }).filter({ hasText: 'Cancelled' }).first()).toBeVisible()
  await step('fændediget cancelled 102A')
}
