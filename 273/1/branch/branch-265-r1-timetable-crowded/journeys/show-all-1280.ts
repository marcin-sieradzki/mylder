import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// Pass rule: at 1280 px a rider opens København H on timetable-crowded; four standing trains show, soonest first, with "Show all 6"; it opens to all six.
export default async ({ page, step, expect }: Journey) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/en?stop=8600626')
  const panel = page.getByRole('dialog', { name: /København H/ })
  await expect(panel).toBeVisible({ timeout: 30000 })
  const region = panel.getByRole('region', { name: 'At the platforms now' })
  const rows = region.getByRole('listitem')
  await expect(rows).toHaveCount(4, { timeout: 20000 })
  const want = [['RE', 'Næstved St.', '07:24'], ['A', 'Hundige St.', '07:25'], ['A', 'Hillerød St.', '07:26'], ['E', 'Køge St.', '07:27'], ['E', 'Holte St.', '07:28'], ['A', 'Hillerød St.', '07:29']]
  for (let i = 0; i < 4; i++) for (const w of want[i]) await expect(rows.nth(i)).toContainText(w)
  const more = region.getByRole('button', { name: 'Show all 6' })
  await expect(more).toHaveAttribute('aria-expanded', 'false')
  await step('four standing with Show all 6')
  await more.click()
  await expect(rows).toHaveCount(6)
  for (let i = 0; i < 6; i++) for (const w of want[i]) await expect(rows.nth(i)).toContainText(w)
  const fewer = region.getByRole('button', { name: 'Show fewer' })
  await expect(fewer).toHaveAttribute('aria-expanded', 'true')
  await step('all six standing')
  await region.getByRole('button', { name: /^Train RE to Næstved St\./ }).click()
  await expect(page).toHaveURL(/trip=/)
  await expect(page).not.toHaveURL(/stop=/)
  await step('standing row opened its trip')
}
