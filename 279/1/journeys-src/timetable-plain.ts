import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'

// Pass rule (#271) on the plain timetable source: the map draws, every trip Timetable only, the source
// timetable, no notice outside a dialog (no Paused, spent, refused-key or source banner) but the planes',
// and About has no Positions, Rejseplanen's realtime, Data budget, Calls this month or Disruptions fact.
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible({ timeout: 60_000 })
  await expect.poll(async () => Number(await page.locator('[data-vehicles]').getAttribute('data-vehicles')), { timeout: 30_000 }).toBeGreaterThan(0)
  const snap = await (await page.request.get('/api/snapshot')).json()
  console.log('fetched', new Date(snap.fetched).toISOString(), 'trips', snap.trips.length, 'source', JSON.stringify(snap.source), 'updates', JSON.stringify(snap.updates), 'pollInterval', snap.pollInterval)
  console.log('SNAPSHOT KEYS', Object.keys(snap).sort().join(','), 'STATUS KEYS', Object.keys(snap.status ?? {}).sort().join(','))
  expect(snap.source.kind).toBe('timetable')
  for (const t of snap.trips) expect(t.state).toBe('timetable-only')
  await page.waitForTimeout(12_000) // planes answer
  const statuses = await page.getByRole('status').evaluateAll((els) =>
    els.filter((e) => !e.closest('[role=dialog]') && (e as HTMLElement).offsetParent !== null).map((e) => (e as HTMLElement).innerText.trim()).filter(Boolean))
  console.log('STATUSES OUTSIDE DIALOGS', JSON.stringify(statuses))
  for (const s of statuses) expect(s).toMatch(/^Planes: recorded adsb\.lol data\.$/)
  const body = await page.locator('body').innerText()
  expect(body).not.toMatch(/paused|used up|key was refused|refused|Recorded data|Simulated|hasn't answered/i)
  await step('timetable map')
  await page.getByRole('button', { name: 'About Mylder' }).click()
  const about = page.getByRole('dialog', { name: 'About Mylder' })
  await expect(about).toBeVisible()
  const text = await about.innerText()
  console.log('ABOUT:\n' + text)
  const terms = (await about.locator('dt').allInnerTexts()).map((t) => t.trim())
  console.log('FACT TERMS', JSON.stringify(terms))
  expect(terms).toContain('Source')
  for (const g of ['Positions', "Rejseplanen's realtime", 'Data budget', 'Calls this month', 'Disruptions']) expect(terms, `no ${g} fact`).not.toContain(g)
  expect(text).not.toMatch(/No position calls|Not connected yet/)
  await about.locator('dt').filter({ hasText: /^Source$/ }).scrollIntoViewIfNeeded()
  await step('about on timetable')
  await page.keyboard.press('Escape')
  await page.goto('/en?tab=disruptions')
  const panel = page.getByRole('dialog', { name: 'Overview' }).getByRole('tabpanel', { name: /^Disruptions/ })
  await expect(panel).toBeVisible({ timeout: 60_000 })
  console.log('DISRUPTIONS:\n' + (await panel.innerText()))
  await expect(panel).toContainText("Cancellations come with Rejseplanen's delays, which are off on this map.")
  await step('disruptions off')
}
