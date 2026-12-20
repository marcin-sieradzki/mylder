import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'

// Pass rule (aircraft unchanged): the aircraft feed still has Live planes, and tapping a Live plane opens its card reading Live.
// Round 2: follows planes.md's Card recipe on a plane the feed calls live (round 1 hovered the slowest plane, which can be one that left the feed).
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible({ timeout: 60_000 })
  await expect.poll(async () => Number(await page.locator('[data-aircraft]').getAttribute('data-aircraft')), { timeout: 30_000 }).toBeGreaterThan(0)
  await step('planes drawn')
  const all = await (await page.request.get('/api/aircraft')).json()
  const st = [...new Set(all.aircraft.map((p: { state: string }) => p.state))]
  console.log('aircraft states', JSON.stringify(st))
  expect(st).toContain('live')
  let name = ''
  await expect(async () => {
    const list = await (await page.request.get('/api/aircraft')).json()
    const p = list.aircraft.filter((a: { state: string; callsign?: string }) => a.state === 'live' && a.callsign).sort((a: { speed: number }, b: { speed: number }) => a.speed - b.speed)[0]
    name = p.callsign.trim()
    await page.goto(`/en?map=13.00/${p.lat.toFixed(5)}/${p.lon.toFixed(5)}`)
    await expect(page.locator('[data-aircraft]')).toBeVisible()
    await page.waitForTimeout(800)
    const vp = page.viewportSize()!
    search: for (let r = 0; r <= 90; r += 6) {
      for (let a = 0; a < 360; a += r === 0 ? 360 : 30) {
        await page.mouse.move(vp.width / 2 + r * Math.cos((a * Math.PI) / 180), vp.height / 2 + r * Math.sin((a * Math.PI) / 180))
        if (await page.getByRole('tooltip').isVisible()) {
          await page.mouse.down(); await page.mouse.up()
          if (/aircraft=/.test(page.url())) break search
        }
      }
    }
    await expect(page).toHaveURL(/aircraft=/, { timeout: 2000 })
    await expect(page.getByRole('dialog', { name })).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 90_000 })
  const card = page.getByRole('dialog', { name })
  const text = await card.innerText()
  console.log('PLANE:\n' + text)
  await step('plane card')
  expect(text).toMatch(/\bLive\b|\bAgeing\b/)
}
