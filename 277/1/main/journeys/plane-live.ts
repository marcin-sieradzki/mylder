import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'

// Pass rule (aircraft unchanged): the aircraft feed still has Live planes, and a tapped plane's card reads its state (Live, Ageing or Estimated).
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible({ timeout: 60_000 })
  await expect.poll(async () => Number(await page.locator('[data-aircraft]').getAttribute('data-aircraft')), { timeout: 30_000 }).toBeGreaterThan(0)
  await step('planes drawn')
  await expect(async () => {
    const list = await (await page.request.get('/api/aircraft')).json()
    const planes = (Array.isArray(list) ? list : list.aircraft) as { lat: number; lon: number; speed: number }[]
    const p = [...planes].sort((a, b) => (a.speed ?? 0) - (b.speed ?? 0))[0]
    await page.goto(`/en?map=13.00/${p.lat.toFixed(5)}/${p.lon.toFixed(5)}`)
    await expect(page.locator('[data-aircraft]')).toBeVisible()
    const vp = page.viewportSize()!
    await page.waitForTimeout(1000)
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
  }).toPass({ timeout: 60_000 })
  const card = page.getByRole('dialog').filter({ hasNot: page.getByRole('tab') }).last()
  await expect(card).toBeVisible()
  const text = await card.innerText()
  console.log('PLANE:\n' + text)
  await step('plane card')
  expect(text).toMatch(/\bLive\b|\bAgeing\b|\bEstimated\b/)
  const all = await (await page.request.get('/api/aircraft')).json()
  const st = [...new Set(all.aircraft.map((p: { state: string }) => p.state))]
  console.log('aircraft states', JSON.stringify(st))
  expect(st).toContain('live')
}
