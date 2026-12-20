import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated /)).toBeVisible({ timeout: 30000 })
  await page.waitForTimeout(3000)
  console.log('before', await page.locator('[data-aircraft]').getAttribute('data-aircraft'))
  await page.getByRole('group', { name: 'Filters' }).getByRole('button', { name: /^Planes/ }).click()
  for (let i = 0; i < 5; i++) { await page.waitForTimeout(2000); console.log('after', await page.locator('[data-aircraft]').getAttribute('data-aircraft'), page.url()) }
  await step('dbg')
}
