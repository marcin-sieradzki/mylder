import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'

// Ticket #267: the demo looks like production: no banner calls the trips simulated or names a
// source production doesn't use; the planes' banner alone says they are recorded.
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect
    .poll(async () => Number(await page.locator('[data-vehicles]').getAttribute('data-vehicles')), { timeout: 30_000 })
    .toBeGreaterThan(0)
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: /^Planes:/ })).toBeVisible({ timeout: 30_000 })
  await step('demo opened')
  const statuses = await page.locator('[role=status]:not([role=dialog] [role=status])').allTextContents()
  console.log('statuses:', JSON.stringify(statuses))
  await expect(page.getByText(/simulated/i)).toHaveCount(0)
  const legend = page.getByRole('list', { name: 'Data states' })
  console.log('legend:', JSON.stringify(await legend.locator('li').allTextContents()))
  await expect(page.getByText(/live positions aren't connected yet/)).toHaveCount(0)
  await page.getByRole('button', { name: 'About Mylder' }).click()
  const about = page.getByRole('dialog', { name: 'About Mylder' })
  await expect(about).toBeVisible()
  console.log('about:', await about.textContent())
  await step('about dialog')
  await page.goto('/en?tab=vehicles')
  await expect(page.getByRole('table', { name: 'Vehicles' })).toBeVisible()
  console.log('vehicles para:', await page.getByRole('tabpanel').getByRole('paragraph').first().textContent())
  await step('vehicles list')
}
