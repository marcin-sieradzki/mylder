import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// latest-right-now: latest-standout, latest-open, latest-panel-head, latest-panel-list, latest-panel-pick.
type Trip = { key: string; line: string; headsign: string; delay?: number; state: string; cancelled?: boolean }
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated /)).toBeVisible()
  const pill = page.getByRole('banner').getByRole('button', { name: /^Latest now [^+—]/ })
  let top: Trip | undefined
  let ranked: Trip[] = []
  await expect(async () => {
    const snap = await (await page.request.get('/api/snapshot')).json()
    ranked = (snap.trips as Trip[])
      .filter((t) => !t.cancelled && t.delay !== undefined && ['live', 'ageing', 'estimated'].includes(t.state))
      .sort((a, b) => b.delay! - a.delay! || (a.key < b.key ? -1 : 1))
    top = ranked[0]
    const n = Math.round(top.delay! / 60)
    await expect(pill).toHaveAccessibleName(new RegExp(`^Latest now ${top.line} ${n} min late at `), { timeout: 1000 })
    await expect(pill).toContainText(`+${n} min`, { timeout: 1000 })
  }).toPass({ timeout: 90_000 })
  await step('pill names the latest trip')
  await pill.click()
  await expect(page).toHaveURL(/[?&]latest=now(&|$)/)
  const panel = page.getByRole('dialog', { name: 'Latest right now' })
  const head = panel.getByRole('region', { name: 'The latest trip' })
  await expect(head.getByRole('heading', { name: `to ${top!.headsign}` })).toBeVisible()
  await expect(head.locator('.pn-VehicleDotLabel')).toHaveText(/Estimated/)
  const rows = panel.getByRole('region', { name: 'Next latest' }).getByRole('button')
  await expect(rows).toHaveCount(4)
  await expect(panel.locator('.pn-SourceLine')).toContainText(/^Of [\d ]+ trips with delays from Rejseplanen now\./)
  await expect(page.locator('[data-vehicles]')).toHaveAttribute('data-spotlight', top!.key)
  await step('panel open, spotlight on the latest')
  await rows.nth(1).click()
  await expect(page).toHaveURL(/[?&]trip=/)
  await expect(page).not.toHaveURL(/latest=/)
  const key = new URL(page.url()).searchParams.get('trip')!
  await expect(page.locator('[data-vehicles]')).toHaveAttribute('data-spotlight', key)
  await expect(page.getByRole('list', { name: 'Stops' })).toBeVisible()
  await step('row picked, its vehicle panel and ring')
}
