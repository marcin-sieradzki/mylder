import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// Regression, planes: draw, filter, credit.
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible({ timeout: 60_000 })
  await expect.poll(async () => Number(await page.locator('[data-aircraft]').getAttribute('data-aircraft')), { timeout: 30_000 }).toBeGreaterThan(0)
  const chip = page.getByRole('group', { name: 'Filters' }).getByRole('button', { name: /^Planes/ })
  await expect(chip).toHaveText(/\d/)
  await expect(page.getByRole('link', { name: '© adsb.lol contributors' })).toBeVisible()
  await step('planes drawn')
  await chip.click()
  await expect.poll(async () => (await page.locator('[data-aircraft]').count()) === 0 ? 'absent' : await page.locator('[data-aircraft]').getAttribute('data-aircraft')).toMatch(/^(0|absent)$/)
  console.log('after Planes off, [data-aircraft]:', (await page.locator('[data-aircraft]').count()) === 0 ? 'absent' : await page.locator('[data-aircraft]').getAttribute('data-aircraft'), 'vehicles element:', await page.locator('[data-vehicles]').count())
  await step('planes off')
  await chip.click()
  await expect.poll(async () => Number(await page.locator('[data-aircraft]').getAttribute('data-aircraft'))).toBeGreaterThan(0)
  await step('planes back')
}
