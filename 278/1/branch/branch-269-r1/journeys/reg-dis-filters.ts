import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// Regression dis-filters: /en?tab=disruptions&hide=bus lists only the modes shown, the count drops to match.
const FROM = Date.UTC(2026, 9, 31, 8, 22, 0)
type Trip = { mode: string; line: string; headsign: string; cancelled?: boolean; cancelledCalls?: number[]; next: { index: number }[] }
const listed = (t: Trip) => t.cancelled || (t.next?.length && (t.cancelledCalls ?? []).some((i) => i >= t.next[0].index))
export default async ({ page, step, expect }: Journey) => {
  await expect.poll(async () => (await (await page.request.get('/api/snapshot')).json()).fetched >= FROM, { timeout: 25 * 60_000, intervals: [10_000] }).toBe(true)
  await page.goto('/en?tab=disruptions')
  const sheet = page.getByRole('dialog', { name: 'Overview' })
  const panel = sheet.getByRole('tabpanel', { name: /^Disruptions/ })
  await expect(panel).toContainText(/Rejseplanen's cancellations · updated/, { timeout: 60_000 })
  await step('all modes')
  const tabAll = (await sheet.getByRole('tab', { name: /^Disruptions/ }).innerText()).replace(/\s+/g, ' ').trim()
  await page.goto('/en?tab=disruptions&hide=bus')
  await expect(panel).toContainText(/Rejseplanen's cancellations · updated|No trip or stop is cancelled now/, { timeout: 60_000 })
  let want: Trip[] = []
  await expect.poll(async () => {
    const snap = await (await page.request.get('/api/snapshot')).json()
    want = snap.trips.filter((t: Trip) => listed(t) && t.mode !== 'bus')
    const n = await panel.getByRole('listitem').count()
    return n === want.length
  }, { timeout: 90_000, intervals: [3000] }).toBe(true)
  const text = await panel.innerText()
  const tab = (await sheet.getByRole('tab', { name: /^Disruptions/ }).innerText()).replace(/\s+/g, ' ').trim()
  console.log('ALL tab', tabAll, '| hide=bus tab', tab, '| want', want.map((t) => `${t.mode} ${t.line} ${t.headsign}`).join('; '), '\n' + text)
  expect(Number(tab.match(/(\d+)$/)?.[1] ?? 0)).toBe(want.length)
  expect(Number(tabAll.match(/(\d+)$/)?.[1] ?? 0)).toBeGreaterThan(want.length)
  const names = await panel.getByRole('listitem').getByRole('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label') ?? ''))
  console.log('BUTTONS', JSON.stringify(names))
  expect(names.filter((n) => /^Bus /.test(n))).toEqual([])
  if (!want.some((t) => t.cancelled)) await expect(panel.getByRole('list', { name: 'Cancelled trips' })).toHaveCount(0)
  await step('buses hidden')
}
