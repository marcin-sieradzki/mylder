import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// Pass rule: on a 360 px phone a rider opens København H on timetable-crowded; six cards in one row, no "Show all".
export default async ({ page, step, expect }: Journey) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await page.goto('/en?stop=8600626')
  const panel = page.getByRole('dialog', { name: /København H/ })
  await expect(panel).toBeVisible({ timeout: 30000 })
  await expect(panel).toHaveAttribute('data-anchor', 'bottom')
  const list = panel.getByRole('list', { name: 'At the platforms now' })
  await expect(list.getByRole('listitem')).toHaveCount(6, { timeout: 20000 })
  await expect(panel.getByRole('button', { name: /^Show all/ })).toHaveCount(0)
  expect(await list.evaluate((e) => getComputedStyle(e).overflowX)).toBe('auto')
  const want = ['Næstved St.', 'Hundige St.', 'Hillerød St.', 'Køge St.', 'Holte St.', 'Hillerød St.']
  for (let i = 0; i < 6; i++) await expect(list.getByRole('listitem').nth(i)).toContainText(want[i])
  const doc = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(doc).toBeLessThanOrEqual(360)
  await step('six cards at 360')
  await list.getByRole('listitem').nth(5).scrollIntoViewIfNeeded()
  await step('scrolled to the sixth card')
}
