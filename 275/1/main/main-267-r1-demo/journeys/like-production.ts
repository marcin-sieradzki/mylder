import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'

// Ticket #267: the demo looks like production: no banner calls the trips simulated or names a
// source production doesn't use; the planes' banner alone says they are recorded.
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/mylder/en')
  await expect
    .poll(async () => Number(await page.locator('[data-vehicles]').getAttribute('data-vehicles')), { timeout: 30_000 })
    .toBeGreaterThan(0)
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: /^Planes:/ })).toBeVisible({ timeout: 30_000 })
  await step('demo opened')
  const statuses = await page.locator('[role=status]:not([role=dialog] [role=status])').allTextContents()
  console.log('statuses:', JSON.stringify(statuses))
  expect(statuses.filter((s) => s.trim() !== '')).toEqual(['Planes: recorded adsb.lol data.'])
  await expect(page.getByText(/simulated/i)).toHaveCount(0)
  const legend = page.getByRole('list', { name: 'Data states' })
  console.log('legend:', JSON.stringify(await legend.locator('li').allTextContents()))
  await expect(page.getByText(/live positions aren't connected yet/)).toHaveCount(0)
  await page.getByRole('button', { name: 'About Mylder' }).click()
  const about = page.getByRole('dialog', { name: 'About Mylder' })
  await expect(about).toBeVisible()
  console.log('about:', await about.textContent())
  // As production on the timetable source with SIRI-ET's delays reads it.
  await expect(about).toContainText("Rejseplanen's timetable, no live positions yet")
  await expect(about).toContainText("Rejseplanen's SIRI-ET, updated 09:")
  await step('about dialog')
  await page.goto('/mylder/en?tab=vehicles')
  const para = page.getByRole('dialog', { name: 'Overview' }).getByRole('tabpanel').getByRole('paragraph').first()
  await expect(para).toHaveText(/^Timetable\W+placed 09:\d\d:\d\d$/, { timeout: 30_000 })
  await step('vehicles list source line')
}
