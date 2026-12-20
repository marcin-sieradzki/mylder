import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// Regression dis-updates-stale on updates:siri-et/quiet: once the feed goes quiet, From Mylder's card heads the tab above
// the cancellations and the tab's count grows by one; no message section at any time.
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en?tab=disruptions')
  const sheet = page.getByRole('dialog', { name: 'Overview' })
  const panel = sheet.getByRole('tabpanel', { name: /^Disruptions/ })
  await expect(panel).toBeVisible({ timeout: 60_000 })
  await expect(panel).toContainText(/Rejseplanen's cancellations · updated \d\d:\d\d|No trip or stop is cancelled now/)
  await expect(panel.getByRole('list', { name: 'From Mylder' })).toHaveCount(0)
  const before = await panel.innerText()
  const tabBefore = (await sheet.getByRole('tab', { name: /^Disruptions/ }).innerText()).replace(/\s+/g, ' ').trim()
  console.log('BEFORE tab', JSON.stringify(tabBefore), '\n' + before)
  expect(before).not.toMatch(/Disruption messages|Active now|Messages from Rejseplanen/)
  await step('fresh feed')
  const card = panel.getByRole('list', { name: 'From Mylder' })
  await expect(card).toContainText('Delays from Rejseplanen not updated since 09:56', { timeout: 9 * 60_000 })
  await expect(card).toContainText('From Mylder, about its own data')
  await expect(card.getByRole('listitem')).toHaveCount(1)
  const after = await panel.innerText()
  const tabAfter = (await sheet.getByRole('tab', { name: /^Disruptions/ }).innerText()).replace(/\s+/g, ' ').trim()
  console.log('AFTER tab', JSON.stringify(tabAfter), '\n' + after)
  const n = (s: string) => Number(s.match(/(\d+)$/)?.[1] ?? 0)
  const snap = await (await page.request.get('/api/snapshot')).json()
  const rows = snap.trips.filter((t: { cancelled?: boolean; cancelledCalls?: number[]; next: { index: number }[] }) => t.cancelled || (t.next?.length && (t.cancelledCalls ?? []).some((i) => i >= t.next[0].index))).length
  console.log('snapshot rows', rows, 'fresh', snap.updates.fresh)
  expect(snap.updates.fresh).toBe(false)
  expect(n(tabAfter)).toBe(rows + 1)
  // the card sits above the cancellations
  expect(after.indexOf('Delays from Rejseplanen not updated')).toBeLessThan(Math.max(after.indexOf("Rejseplanen's cancellations"), after.indexOf('No trip or stop')))
  expect(after).not.toMatch(/Disruption messages|Active now|Messages from Rejseplanen/)
  await expect(page.getByRole('status').filter({ hasText: /hasn't answered|paused/ })).toHaveCount(0)
  await step('quiet feed card')
  await page.goto('/da?tab=disruptions')
  const da = page.getByRole('dialog', { name: 'Overblik' }).getByRole('list', { name: 'Fra Mylder' })
  await expect(da).toContainText('Forsinkelser fra Rejseplanen ikke opdateret siden 09:56', { timeout: 60_000 })
  await step('quiet feed card, danish')
}
