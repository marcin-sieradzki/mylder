import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// stop-panel: With SIRI-ET's delays, Nørreport St.
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en?stop=6584')
  const deps = page.getByRole('list', { name: 'Departures' })
  await expect(deps).toBeVisible({ timeout: 20_000 })
  await expect(deps).toContainText('Estimated')
  await expect(deps).toContainText('Timetable only')
  await expect(deps).toContainText('~')
  await expect(deps).toContainText('Metro: planned times')
  await expect(page.getByText("Countdowns use the timetable, moved by Rejseplanen's delay where a trip has one; the rest use the timetable alone.")).toBeVisible()
  await expect(page.getByRole('dialog').filter({ has: deps })).toContainText(/Timetable and Rejseplanen's delays\W+updated \d\d:\d\d:\d\d/)
  await expect(page.getByRole('dialog').filter({ has: deps })).not.toContainText("live times aren't connected yet")
  await step('norreport departures')
  await page.getByRole('tab', { name: 'Arrivals' }).click()
  await expect(page.getByRole('list', { name: 'Arrivals' })).toContainText('Estimated')
  await step('arrivals')
}
