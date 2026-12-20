import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated /)).toBeVisible({ timeout: 30000 })
  const snap = await (await page.request.get('/api/snapshot')).json()
  const m = snap.trips.find((t: any) => t.mode === 'metro' && t.waiting) ?? snap.trips.find((t: any) => t.mode === 'metro')
  await page.goto(`/en?map=16.00/${m.position[0]}/${m.position[1]}`)
  await expect(page.getByRole('banner').getByText(/^Updated /)).toBeVisible({ timeout: 30000 })
  await page.getByRole('button', { name: 'Pause' }).click()
  await step('centred on metro ' + m.key)
  const vp = page.viewportSize()!
  await expect(async () => {
    let ok = false
    for (const [dx, dy] of [[0,0],[6,0],[-6,0],[0,6],[0,-6],[12,0],[-12,0],[0,12],[0,-12],[20,0],[-20,0],[0,20],[0,-20],[30,0],[-30,0],[0,30],[0,-30]]) {
      await page.mouse.move(vp.width / 2 + dx, vp.height / 2 + dy)
      await page.waitForTimeout(150)
      const tt = page.getByRole('tooltip')
      if (await tt.isVisible() && /Timetable only/.test((await tt.textContent()) ?? '') && /M\d/.test((await tt.textContent()) ?? '')) { ok = true; break }
    }
    expect(ok).toBe(true)
  }).toPass({ timeout: 40000 })
  await step('metro card timetable only')
}
