import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'

// Pass rule: open the map on updates:siri-et → it draws every trip that isn't cancelled, each
// Estimated (hollow) or Timetable only, none Live or Ageing, and looks as main does at the same view.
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
  const states = new Set(snap.trips.map((t: { state: string }) => t.state))
  console.log('states', [...states], 'trips', snap.trips.length, 'updates', JSON.stringify(snap.updates))
  expect([...states].every((s) => s === 'estimated' || s === 'timetable-only')).toBe(true)
  expect(snap.updates.fresh).toBe(true)
  await page.waitForTimeout(3000)
  await step('city at zoom 13')
  await page.getByRole('button', { name: 'Pause' }).click()
  await page.goto('/en?map=15.00/55.67600/12.56800')
  await expect(page.locator('[data-vehicles]')).toBeVisible()
  await page.getByRole('button', { name: 'Pause' }).click()
  await page.waitForTimeout(3000)
  await step('centre at zoom 15 paused')
  const buses = snap.trips.filter((t: { mode: string; state: string; cancelled?: boolean; waiting?: boolean }) => t.mode === 'bus' && t.state === 'estimated' && !t.cancelled && !t.waiting)
  expect(buses.length, 'Estimated buses').toBeGreaterThan(0)
  const vp = page.viewportSize()!
  let found = false
  for (const bus0 of buses.slice(0, 6)) {
    const fresh = await (await page.request.get('/api/snapshot')).json()
    const bus = fresh.trips.find((t: { key: string }) => t.key === bus0.key) ?? bus0
    await page.goto(`/en?map=15.00/${bus.position[0].toFixed(5)}/${bus.position[1].toFixed(5)}`)
    await expect(page.locator('[data-vehicles]')).toBeVisible()
    await page.getByRole('button', { name: 'Pause' }).click()
    await page.waitForTimeout(1500)
    search: for (let r = 0; r <= 240; r += 10) {
      for (let a = 0; a < 360; a += r === 0 ? 360 : Math.max(8, 600 / Math.max(r, 1))) {
        await page.mouse.move(vp.width / 2 + r * Math.cos((a * Math.PI) / 180), vp.height / 2 + r * Math.sin((a * Math.PI) / 180))
        if (await page.getByRole('tooltip').filter({ hasText: 'Estimated' }).isVisible()) { found = true; break search }
      }
    }
    if (found) break
  }
  expect(found, 'an Estimated dot near an Estimated bus').toBe(true)
  const tip = await page.getByRole('tooltip').filter({ hasText: 'Estimated' }).innerText()
  console.log('tooltip', tip)
  expect(tip).toMatch(/Estimated from stops and timetable, not GPS/)
  await step('estimated bus card')
}
