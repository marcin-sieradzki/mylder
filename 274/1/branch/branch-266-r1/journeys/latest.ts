import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated /)).toBeVisible({ timeout: 30000 })
  const pill = page.getByRole('banner').getByRole('button', { name: /^Latest now [^+—]/ })
  let top: any
  await expect(async () => {
    const s = await (await page.request.get('/api/snapshot')).json()
    const c = s.trips.filter((t: any) => !t.cancelled && t.delay != null && ['live', 'ageing', 'estimated'].includes(t.state))
    c.sort((a: any, b: any) => b.delay - a.delay || (a.key < b.key ? -1 : 1))
    top = c[0]
    const n = Math.round(top.delay / 60)
    await expect(pill).toHaveAccessibleName(new RegExp('^Latest now ' + top.line + ' ' + n + ' min late at '), { timeout: 2000 })
  }).toPass({ timeout: 30000 })
  await step('pill names ' + top.key)
  await pill.click()
  await expect(page).toHaveURL(/latest=now/)
  const dlg = page.getByRole('dialog', { name: 'Latest right now' })
  await expect(dlg).toBeVisible()
  await expect(dlg.getByRole('region', { name: 'The latest trip' })).toBeVisible()
  await expect(dlg.getByRole('region', { name: 'Next latest' }).getByRole('button')).toHaveCount(4)
  await expect(dlg).toContainText(/Of [\d ]+ trips with delays from Rejseplanen now\./)
  await step('latest panel')
  await dlg.getByRole('region', { name: 'Next latest' }).getByRole('button').first().click()
  await expect(page).toHaveURL(/trip=/)
  await expect(page).not.toHaveURL(/latest=/)
  await expect(page.locator('[data-vehicles]')).toHaveAttribute('data-spotlight', /.+/)
  await step('picked next latest')
}
