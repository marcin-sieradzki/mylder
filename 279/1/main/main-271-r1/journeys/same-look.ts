import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'

// Pass rule (#271): open the map on updates:siri-et → the same map as before: every trip that isn't
// cancelled drawn, the legend's Estimated, Timetable only, No signal and Planes, the controls, the
// credit, City pulse, planes drawn; the only notice outside a dialog is "Planes: recorded adsb.lol data."
// (no Paused, spent, refused-key or source banner).
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en?map=13.00/55.67600/12.56800')
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole('region', { name: "Map of Copenhagen's transit, from timetables and delays" })).toBeVisible()
  await expect
    .poll(async () => {
      const snap = await (await page.request.get('/api/snapshot')).json()
      const drawn = Number(await page.locator('[data-vehicles]').getAttribute('data-vehicles'))
      return drawn - snap.trips.filter((t: { cancelled?: boolean }) => !t.cancelled).length
    }, { timeout: 30_000 })
    .toBe(0)
  const snap = await (await page.request.get('/api/snapshot')).json()
  const states = [...new Set(snap.trips.map((t: { state: string }) => t.state))]
  console.log('fetched', new Date(snap.fetched).toISOString(), 'states', states, 'trips', snap.trips.length, 'updates', JSON.stringify(snap.updates), 'pollInterval', snap.pollInterval, 'source', JSON.stringify(snap.source))
  console.log('SNAPSHOT KEYS', Object.keys(snap).sort().join(','), 'STATUS KEYS', Object.keys(snap.status ?? {}).sort().join(','))
  expect(states.every((s) => s === 'estimated' || s === 'timetable-only')).toBe(true)
  expect(snap.updates.fresh).toBe(true)
  const legend = page.getByRole('list', { name: 'Data states' })
  await expect(legend).toBeVisible()
  const items = (await legend.getByRole('listitem').allInnerTexts()).map((t) => t.trim().replace(/\s+/g, ' ')).filter(Boolean)
  console.log('LEGEND', JSON.stringify(items))
  expect(items.join(' | ')).toMatch(/Estimated[\s\S]*Timetable only[\s\S]*No signal[\s\S]*Planes/)
  expect(items.join(' | ')).not.toMatch(/\bLive\b|\bAgeing\b/)
  await expect(page.getByRole('toolbar', { name: 'Map controls' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Rejseplanen' })).toBeVisible()
  await expect(page.getByText('Planes: recorded adsb.lol data.')).toBeVisible()
  await expect.poll(async () => Number(await page.locator('[data-aircraft]').getAttribute('data-aircraft')), { timeout: 30_000 }).toBeGreaterThan(0)
  // every visible status outside a dialog
  const statuses = await page.getByRole('status').evaluateAll((els) =>
    els.filter((e) => !e.closest('[role=dialog]') && (e as HTMLElement).offsetParent !== null).map((e) => (e as HTMLElement).innerText.trim()).filter(Boolean))
  console.log('STATUSES OUTSIDE DIALOGS', JSON.stringify(statuses))
  for (const s of statuses) expect(s).toMatch(/^Planes: recorded adsb\.lol data\.$/)
  const body = await page.locator('body').innerText()
  expect(body).not.toMatch(/paused|used up|calls are used|key was refused|refused|Recorded data|Simulated/i)
  await page.getByRole('button', { name: 'Pause' }).click()
  await page.waitForTimeout(3000)
  await step('city at zoom 13 with chrome')
  const sheet = page.getByRole('dialog', { name: 'Overview' })
  await expect(sheet.getByRole('group', { name: 'On the move' })).toBeVisible()
  await expect(sheet.getByRole('group', { name: 'Average delay' })).toBeVisible()
  await expect(sheet.getByRole('region', { name: 'With delays, by mode' })).toBeVisible()
  console.log('PULSE:\n' + (await sheet.innerText()))
  await sheet.getByRole('region', { name: 'With delays, by mode' }).scrollIntoViewIfNeeded()
  await step('city pulse')
  const sure = sheet.getByRole('list', { name: 'How sure are we?' })
  if (await sure.count()) { await sure.scrollIntoViewIfNeeded(); await step('how sure are we') }
  await page.goto('/da?map=13.00/55.67600/12.56800')
  await expect(page.getByRole('banner')).toBeVisible({ timeout: 60_000 })
  await page.waitForTimeout(3000)
  const daStatuses = await page.getByRole('status').evaluateAll((els) =>
    els.filter((e) => !e.closest('[role=dialog]') && (e as HTMLElement).offsetParent !== null).map((e) => (e as HTMLElement).innerText.trim()).filter(Boolean))
  console.log('DA STATUSES', JSON.stringify(daStatuses))
  await step('danish map')
}
