import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// planes: draw, filter, credit.
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  const drawn = async () => Number(await page.locator('[data-aircraft]').getAttribute('data-aircraft'))
  await expect.poll(drawn, { timeout: 30_000 }).toBeGreaterThan(0)
  const chip = page.getByRole('group', { name: 'Filters' }).getByRole('button', { name: /^Planes/ })
  await expect(chip).toHaveText(/^Planes \d+$/)
  await expect(page.getByRole('link', { name: '© adsb.lol contributors' })).toBeVisible()
  await step('planes drawn')
  await chip.click()
  // With the planes off, the map's element no longer carries data-aircraft at all, or reads 0.
  await expect.poll(async () => (await page.locator('[data-aircraft]').count()) === 0 || (await page.locator('[data-aircraft="0"]').count()) === 1).toBe(true)
  await expect(chip).toHaveText(/^Planes$/)
  await step('planes off')
  await chip.click()
  await expect.poll(drawn).toBeGreaterThan(0)
  await step('planes back')
}
