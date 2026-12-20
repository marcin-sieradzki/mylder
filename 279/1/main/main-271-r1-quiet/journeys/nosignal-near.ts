import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'

// Pass rule (#271) on updates:siri-et/quiet: once the feed goes quiet, open a No signal bus's panel →
// its where-line reads "Near <stop>" (not "Last seen near <stop>"), with "No signal since 09:56; ...".
type Trip = { key: string; mode: string; line: string; headsign: string; state: string; waiting?: boolean; cancelled?: boolean }
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible({ timeout: 60_000 })
  await step('fresh feed map')
  await expect.poll(async () => (await (await page.request.get('/api/snapshot')).json()).updates.fresh, { timeout: 9 * 60_000, intervals: [10_000] }).toBe(false)
  const snap = await (await page.request.get('/api/snapshot')).json()
  const ns: Trip[] = snap.trips.filter((t: Trip) => t.state === 'no-signal' && t.mode === 'bus' && !t.waiting && !t.cancelled)
  console.log('fetched', new Date(snap.fetched).toISOString(), 'no-signal buses', ns.length, 'updates', JSON.stringify(snap.updates))
  expect(ns.length, 'a No signal bus underway').toBeGreaterThan(0)
  const t = ns[0]
  await page.goto(`/en?trip=${t.key}`)
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const panel = page.getByRole('dialog', { name: new RegExp(`to ${esc(t.headsign)}`) })
  await expect(panel).toBeVisible({ timeout: 60_000 })
  await expect(panel).toContainText('No signal since 09:56; moving on the timetable and its last delay.')
  await expect(panel.getByText(/^Near \S/)).toBeVisible({ timeout: 30_000 })
  const text = await panel.innerText()
  console.log('PANEL EN:\n' + text.slice(0, 900))
  expect(text).toMatch(/(^|\n)\s*Near \S/)
  expect(text).not.toMatch(/Last seen/)
  await step('no signal bus panel')
  await page.goto(`/da?trip=${t.key}`)
  const da = page.getByRole('dialog', { name: new RegExp(`mod ${esc(t.headsign)}`) })
  await expect(da).toBeVisible({ timeout: 60_000 })
  await expect(da).toContainText(/Intet signal siden 09:56/, { timeout: 30_000 })
  await expect(da.getByText(/^Nær \S/)).toBeVisible({ timeout: 30_000 })
  const daText = await da.innerText()
  console.log('PANEL DA:\n' + daText.slice(0, 900))
  expect(daText).not.toMatch(/Sidst set/i)
  await step('no signal bus panel, danish')
}
