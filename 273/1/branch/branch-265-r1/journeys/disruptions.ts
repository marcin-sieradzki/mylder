import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en?tab=disruptions')
  await expect(page.getByRole('banner').getByText(/^Updated /)).toBeVisible({ timeout: 30000 })
  const sheet = page.getByRole('dialog', { name: 'Overview' })
  const panel = sheet.getByRole('tabpanel')
  await expect(panel).toHaveText("Disruption messages come with Rejseplanen's live connection, which isn't connected yet.")
  await expect(panel.getByRole('list')).toHaveCount(0)
  await expect(sheet.getByRole('tab', { name: /^Disruptions/ })).toHaveText(/^Disruptions$/)
  await step('disruptions on siri-et')
  await page.getByRole('link', { name: 'Rejseplanen' }).first().click()
  const about = page.getByRole('dialog', { name: 'About Mylder' })
  await expect(about).toBeVisible()
  await expect(about).toContainText('Not connected yet')
  await step('about disruptions fact')
}
