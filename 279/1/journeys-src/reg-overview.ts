import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// Regression, overview-sheet: overview-delays (Average delay, With delays by mode), list-rows, list-search, sheet-tabs.
// Round 2: the mean counts only trips with a known delay, as the figure says; an Estimated trip whose update only cancels calls (s-tog A at Hillerød, 09:11) has none.
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible({ timeout: 60_000 })
  const sheet = page.getByRole('dialog', { name: 'Overview' })
  const avg = sheet.getByRole('group', { name: 'Average delay' })
  await expect(avg).toContainText('min, vehicles with a known delay, Metro left out')
  await expect.poll(async () => {
    const snap = await (await page.request.get('/api/snapshot')).json()
    const ds = snap.trips.filter((t: { state: string; cancelled?: boolean; mode: string }) => t.state === 'estimated' && !t.cancelled && t.mode !== 'metro' && typeof (t as { delay?: number }).delay === 'number').map((t: { delay: number }) => t.delay)
    const mean = ds.reduce((a: number, b: number) => a + b, 0) / ds.length / 60
    const shown = Number((await avg.innerText()).match(/([+−-]?\d+\.\d)/)![1].replace('−', '-'))
    console.log('avg shown', shown, 'snapshot mean', mean.toFixed(3), 'n', ds.length)
    return Math.abs(shown - mean) < 0.051
  }, { timeout: 30_000 }).toBe(true)
  const withDelays = sheet.getByRole('region', { name: 'With delays, by mode' })
  await expect(withDelays).toBeVisible()
  await expect(withDelays).toContainText(/\d+\/\d+ · Movia/)
  await expect(withDelays).toContainText('No realtime from the Metro; placed from the timetable')
  await expect(withDelays).toContainText('Rejseplanen sends no delays for this mode; placed from the timetable')
  await withDelays.scrollIntoViewIfNeeded()
  await step('city pulse with delays')
  await sheet.getByRole('tab', { name: /^Vehicles/ }).click()
  await expect(page).toHaveURL(/tab=vehicles/)
  const table = sheet.getByRole('table', { name: 'Vehicles' })
  await expect.poll(async () => (await table.getByRole('row').count()) - 1 - Number(await page.locator('[data-vehicles]').getAttribute('data-vehicles')), { timeout: 30_000 }).toBe(0)
  await expect(table.getByRole('columnheader', { name: /Delay/ })).toBeVisible()
  await step('vehicles list')
  await sheet.getByLabel('Search lines and destinations').fill('5C')
  await expect.poll(async () => { const rows = await table.getByRole('row').allInnerTexts(); return rows.slice(1).every((r) => /5C/.test(r)) && rows.length > 1 }).toBe(true)
  await step('search 5C')
  await sheet.getByLabel('Search lines and destinations').fill('zzz')
  await expect(sheet.getByText('No vehicles match.')).toBeVisible()
  await step('search zzz')
}
