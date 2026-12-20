import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// Regression, language-and-about: lang-switch, about-open, about-delays, the credit.
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en?line=5C')
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText(/Delays: Rejsekort & Rejseplan A\/S/)).toBeVisible()
  await step('english with line')
  await page.getByRole('navigation', { name: 'Language' }).getByRole('link', { name: 'Dansk' }).click()
  await expect(page).toHaveURL(/\/da\?line=5C/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'da')
  await expect(page.getByText(/Forsinkelser: Rejsekort & Rejseplan A\/S/)).toBeVisible()
  await step('danish with line')
  await page.getByRole('navigation', { name: 'Sprog' }).getByRole('link', { name: 'English' }).click()
  await expect(page).toHaveURL(/\/en\?line=5C/)
  await page.getByRole('button', { name: 'About Mylder' }).click()
  const about = page.getByRole('dialog', { name: 'About Mylder' })
  await expect(about).toBeVisible()
  await expect(about).toContainText(/Rejseplanen's SIRI-ET, updated \d\d:\d\d:\d\d/)
  await expect(about).toContainText('Delays and cancellations: Rejsekort & Rejseplan A/S, through Rejseplanen\'s SIRI-ET.')
  await step('about with delays')
  await page.keyboard.press('Escape')
  await expect(about).toBeHidden()
  await step('about closed')
}
