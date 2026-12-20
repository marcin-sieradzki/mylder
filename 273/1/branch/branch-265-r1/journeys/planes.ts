import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated /)).toBeVisible({ timeout: 30000 })
  await expect.poll(async () => Number(await page.locator('[data-aircraft]').getAttribute('data-aircraft')), { timeout: 30000 }).toBeGreaterThan(0)
  const chip = page.getByRole('group', { name: 'Filters' }).getByRole('button', { name: /^Planes/ })
  await expect(chip).toContainText(/\d/)
  await expect(page.getByRole('link', { name: '© adsb.lol contributors' })).toBeVisible()
  await step('planes drawn')
  await chip.click()
  // the map drops data-aircraft when the Planes filter is off (the recipe says it reads 0)
  await expect.poll(async () => { const el = page.locator('[data-vehicles]'); return Number((await el.getAttribute('data-aircraft')) ?? 0) }).toBe(0)
  await expect(page).toHaveURL(/hide=aircraft/)
  await step('planes hidden')
  await chip.click()
  await expect.poll(async () => Number(await page.locator('[data-aircraft]').getAttribute('data-aircraft'))).toBeGreaterThan(0)
  await step('planes back')
}
