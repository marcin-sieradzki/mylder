import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// Regression, moving-map: map-draw, map-chrome, map-delays (Metro Timetable only), map-filter, map-3d keys.
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible({ timeout: 60_000 })
  const region = page.getByRole('region', { name: "Map of Copenhagen's transit, from timetables and delays" })
  await expect(region).toBeVisible()
  await expect(page.getByRole('list', { name: 'Data states' })).toBeVisible()
  await expect(page.getByRole('toolbar', { name: 'Map controls' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Rejseplanen' })).toBeVisible()
  await expect(page.getByText('Planes: recorded adsb.lol data.')).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'Recorded data' })).toHaveCount(0)
  const nonCancelled = async () => (await (await page.request.get('/api/snapshot')).json()).trips.filter((t: { cancelled?: boolean }) => !t.cancelled).length
  await expect.poll(async () => Number(await page.locator('[data-vehicles]').getAttribute('data-vehicles')) - (await nonCancelled()), { timeout: 30_000 }).toBe(0)
  const snap = await (await page.request.get('/api/snapshot')).json()
  expect(snap.updates.kind).toBe('recording'); expect(snap.updates.fresh).toBe(true)
  for (const t of snap.trips) { expect(['estimated', 'timetable-only']).toContain(t.state); if (t.mode === 'metro') expect(t.state).toBe('timetable-only'); if (t.state === 'estimated') expect(t.updated).toBeTruthy() }
  await step('map chrome')
  // filter
  const filters = page.getByRole('group', { name: 'Filters' })
  const before = Number(await page.locator('[data-vehicles]').getAttribute('data-vehicles'))
  const chip = filters.getByRole('button', { name: /^Bus/ })
  const busCount = Number((await chip.innerText()).replace(/\D/g, ''))
  await chip.click()
  await expect.poll(async () => before - Number(await page.locator('[data-vehicles]').getAttribute('data-vehicles'))).toBeGreaterThanOrEqual(busCount - 5)
  await expect(chip).toHaveText(/\d/)
  await step('buses filtered off')
  await chip.click()
  await expect.poll(async () => Number(await page.locator('[data-vehicles]').getAttribute('data-vehicles')) - (await nonCancelled()), { timeout: 30_000 }).toBe(0)
  await step('buses back')
  // Metro Timetable only
  const metro = snap.trips.filter((t: { mode: string; waiting?: boolean }) => t.mode === 'metro' && !t.waiting)
  const vp = page.viewportSize()!
  let found = false
  for (const m0 of metro.slice(0, 5)) {
    const fresh = await (await page.request.get('/api/snapshot')).json()
    const m = fresh.trips.find((t: { key: string }) => t.key === m0.key) ?? m0
    await page.goto(`/en?map=15.00/${m.position[0].toFixed(5)}/${m.position[1].toFixed(5)}`)
    await expect(page.locator('[data-vehicles]')).toBeVisible()
    await page.getByRole('button', { name: 'Pause' }).click()
    await page.waitForTimeout(1500)
    search: for (let r = 0; r <= 200; r += 10) for (let a = 0; a < 360; a += r === 0 ? 360 : Math.max(8, 600 / r)) {
      await page.mouse.move(vp.width / 2 + r * Math.cos((a * Math.PI) / 180), vp.height / 2 + r * Math.sin((a * Math.PI) / 180))
      if (await page.getByRole('tooltip').filter({ hasText: 'Metro' }).isVisible()) { found = true; break search }
    }
    if (found) break
  }
  expect(found, 'a Metro dot').toBe(true)
  await expect(page.getByRole('tooltip').filter({ hasText: 'Metro' })).toContainText('Timetable only')
  await step('metro card timetable only')
  // tilt and turn by keys
  await page.goto('/en')
  await expect(region).toBeVisible()
  await region.focus()
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowUp')
  for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+ArrowRight')
  await expect(page.locator('[data-vehicles]')).toHaveAttribute('data-tilt', '30', { timeout: 15_000 })
  await expect(page.locator('[data-vehicles]')).toHaveAttribute('data-heading', '30')
  await step('tilted and turned')
  await page.getByRole('button', { name: 'Centre the map' }).click()
  await expect(page.locator('[data-vehicles]')).toHaveAttribute('data-tilt', '0', { timeout: 15_000 })
  await step('back flat')
}
