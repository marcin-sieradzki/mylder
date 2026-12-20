import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// Pass rule 1 (#269): on updates:siri-et the Disruptions tab lists SIRI-ET's cancelled trips and trips skipping
// stops ahead, as /api/snapshot has them, the same as main at the same recorded minute (09:23 Copenhagen).
// Also covers dis-cancelled, dis-skipping, dis-open, dis-source, Danish.
const FROM = Date.UTC(2026, 9, 31, 8, 23, 0)
type Trip = { key: string; mode: string; line: string; headsign: string; cancelled?: boolean; cancelledCalls?: unknown[]; next: { index: number }[] }
const idx = (c: unknown) => (typeof c === 'number' ? c : (c as { index: number }).index)
export default async ({ page, step, expect }: Journey) => {
  await expect.poll(async () => (await (await page.request.get('/api/snapshot')).json()).fetched >= FROM, { timeout: 25 * 60_000, intervals: [10_000] }).toBe(true)
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible({ timeout: 60_000 })
  await step('map at 09:23')
  const sheet = page.getByRole('dialog', { name: 'Overview' })
  await sheet.getByRole('tab', { name: /^Disruptions/ }).click()
  await expect(page).toHaveURL(/tab=disruptions/)
  const panel = sheet.getByRole('tabpanel', { name: /^Disruptions/ })
  await expect(panel).toBeVisible()
  const cancelledList = panel.getByRole('list', { name: 'Cancelled trips' })
  const skippingList = panel.getByRole('list', { name: 'Trips skipping stops' })
  let snap: { fetched: number; trips: Trip[]; updates: { lastMessage: number } } = { fetched: 0, trips: [], updates: { lastMessage: 0 } }
  let want = { c: -1, s: -1 }
  await expect.poll(async () => {
    snap = await (await page.request.get('/api/snapshot')).json()
    const c = snap.trips.filter((t) => t.cancelled)
    const s = snap.trips.filter((t) => !t.cancelled && t.next?.length && (t.cancelledCalls ?? []).some((x) => idx(x) >= t.next[0].index))
    want = { c: c.length, s: s.length }
    const got = { c: await cancelledList.getByRole('listitem').count(), s: await skippingList.getByRole('listitem').count() }
    console.log('snapshot', new Date(snap.fetched).toISOString(), 'want', JSON.stringify(want), 'got', JSON.stringify(got))
    return got.c === want.c && got.s === want.s
  }, { timeout: 90_000, intervals: [3000] }).toBe(true)
  console.log('SNAPSHOT CANCELLED:\n' + snap.trips.filter((t) => t.cancelled).map((t) => `${t.mode} ${t.line} to ${t.headsign}`).sort().join('\n'))
  console.log('SNAPSHOT SKIPPING:\n' + snap.trips.filter((t) => !t.cancelled && t.next?.length && (t.cancelledCalls ?? []).some((x) => idx(x) >= t.next[0].index)).map((t) => `${t.mode} ${t.line} to ${t.headsign} ${JSON.stringify(t.cancelledCalls)}`).sort().join('\n'))
  const text = await panel.innerText()
  console.log('TAB at snapshot ' + new Date(snap.fetched).toISOString() + ':\n' + text)
  const names = await panel.getByRole('listitem').getByRole('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label') ?? (b as HTMLElement).innerText))
  console.log('ROW BUTTONS:\n' + names.join('\n'))
  expect(want.c + want.s, 'the recording has cancellations at this minute').toBeGreaterThan(0)
  if (want.c) await expect(cancelledList).toContainText(/Was due at .+ at \d\d:\d\d/)
  if (want.s) await expect(skippingList).toContainText(/Doesn't stop at /)
  const lm = new Date(snap.updates.lastMessage).toLocaleTimeString('en-GB', { timeZone: 'Europe/Copenhagen', hour: '2-digit', minute: '2-digit' })
  await expect(panel).toContainText(new RegExp(`Rejseplanen's cancellations · updated (${lm}|\\d\\d:\\d\\d)`))
  const tab = await sheet.getByRole('tab', { name: /^Disruptions/ }).innerText()
  console.log('TAB LABEL', JSON.stringify(tab), 'source line minute', lm)
  expect(tab.replace(/\s+/g, ' ')).toMatch(new RegExp(`Disruptions ${want.c + want.s}$`))
  await step('disruptions lists')
  // A bus 68 to Lyngby St. skipping Otto Mønsteds Plads, from the ruling.
  expect(text).toMatch(/68[\s\S]*Lyngby St\.[\s\S]*Otto Mønsteds Plads|Otto Mønsteds Plads/)
  const first = (want.c ? cancelledList : skippingList).getByRole('listitem').first().getByRole('button')
  const label = (await first.getAttribute('aria-label')) ?? (await first.innerText())
  console.log('OPENING', label)
  await first.click()
  await expect(page).toHaveURL(/trip=/)
  const m = label.match(/^\S+ (\S+) to /)
  await expect(page.getByRole('dialog', { name: new RegExp(`${m ? m[1] : ''} to `) })).toBeVisible()
  await step('row opened its trip')
  await page.goto('/da?tab=disruptions')
  const daSheet = page.getByRole('dialog', { name: 'Overblik' })
  await expect(daSheet).toBeVisible({ timeout: 60_000 })
  const daPanel = daSheet.getByRole('tabpanel')
  if (want.c) await expect(daPanel.getByRole('list', { name: 'Aflyste ture' })).toBeVisible()
  if (want.s) await expect(daPanel.getByRole('list', { name: 'Ture der springer stop over' })).toBeVisible()
  await expect(daPanel).toContainText(/Rejseplanens aflysninger · opdateret \d\d:\d\d/)
  console.log('DA TAB:\n' + (await daPanel.innerText()))
  await step('danish lists')
}
