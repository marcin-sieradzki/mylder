import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
const MAP = "Map of Copenhagen's transit, from timetables and delays"
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible({ timeout: 30000 })
  await expect(page.getByRole('region', { name: MAP })).toBeVisible()
  await step('map loaded')
  const live = async () => (await (await page.request.get('/api/snapshot')).json())
  await expect(async () => {
    const s = await live()
    const n = s.trips.filter((t: any) => !t.cancelled).length
    expect(Number(await page.locator('[data-vehicles]').getAttribute('data-vehicles'))).toBe(n)
  }).toPass({ timeout: 30000 })
  const s = await live()
  expect(s.updates.kind).toBe('recording')
  expect(s.updates.fresh).toBe(true)
  expect(s.source.kind).toBe('timetable')
  for (const t of s.trips) {
    expect(['estimated', 'timetable-only']).toContain(t.state)
    if (t.state === 'estimated') expect(t.updated).toBeTruthy()
    if (t.mode === 'metro') expect(t.state).toBe('timetable-only')
  }
  // chrome
  await expect(page.getByRole('list', { name: 'Data states' })).toBeVisible()
  await expect(page.getByRole('toolbar', { name: 'Map controls' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Rejseplanen' })).toBeVisible()
  await expect(page.getByText('Planes: recorded adsb.lol data.')).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'Recorded data' })).toHaveCount(0)
  await expect(page.getByText(/paused/i)).toHaveCount(0)
  await step('chrome checked')
  // filter
  const bus = page.getByRole('group', { name: 'Filters' }).getByRole('button', { name: /^Bus/ })
  const before = Number(await page.locator('[data-vehicles]').getAttribute('data-vehicles'))
  const chip = Number(((await bus.textContent()) ?? '').replace(/\D/g, ''))
  await bus.click()
  await expect.poll(async () => before - Number(await page.locator('[data-vehicles]').getAttribute('data-vehicles'))).toBeGreaterThanOrEqual(chip - 5)
  await step('buses hidden')
  await bus.click()
  await expect.poll(async () => Number(await page.locator('[data-vehicles]').getAttribute('data-vehicles'))).toBeGreaterThan(before - 20)
  await step('buses back')
  // card on an estimated bus, and metro timetable only
  await page.getByRole('button', { name: 'Pause' }).click()
  const snap = await live()
  const ests = snap.trips.filter((t: any) => t.state === 'estimated' && t.mode === 'bus' && !t.cancelled && !t.waiting).slice(0, 6)
  let found = ''
  const offs: number[][] = []
  for (let r = 0; r <= 40; r += 5) for (const [a, b] of [[0,0],[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]) offs.push([a * r, b * r])
  for (const est of ests) {
    await page.goto(`/en?map=16.00/${est.position[0]}/${est.position[1]}`)
    await expect(page.getByRole('region', { name: MAP })).toBeVisible()
    await page.getByRole('button', { name: 'Pause' }).click()
    await page.waitForTimeout(1500)
    const vp = page.viewportSize()!
    const cx = vp.width / 2, cy = vp.height / 2
    for (const [dx, dy] of offs) {
      await page.mouse.move(cx + dx, cy + dy)
      await page.waitForTimeout(80)
      const tt = page.getByRole('tooltip')
      if (await tt.isVisible() && /Estimated from stops and timetable, not GPS/.test((await tt.textContent()) ?? '')) { found = est.key; break }
    }
    if (found) break
  }
  expect(found, 'an Estimated bus card with the not-GPS line').not.toBe('')
  await step('estimated card')
  // zoom
  const scale = page.getByText(/\d+\s(m|km)$/)
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await page.waitForTimeout(800)
  await step('zoomed in')
  // tilt by keys
  await page.getByRole('region', { name: MAP }).focus()
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowUp')
  for (let i = 0; i < 2; i++) await page.keyboard.press('Shift+ArrowRight')
  await expect(page.locator('[data-vehicles]')).toHaveAttribute('data-tilt', '30', { timeout: 15000 })
  await expect(page.locator('[data-vehicles]')).toHaveAttribute('data-heading', '30', { timeout: 15000 })
  await expect(scale).toBeHidden()
  await step('tilted and turned')
  await page.getByRole('button', { name: 'Centre the map' }).click()
  await expect(page.locator('[data-vehicles]')).toHaveAttribute('data-tilt', '0', { timeout: 15000 })
  await step('centred')
}
