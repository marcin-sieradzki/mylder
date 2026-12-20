import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// moving-map: map-delays, map-draw, map-chrome on updates:siri-et.
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible()
  await step('map loaded')
  await expect(async () => {
    const snap = await (await page.request.get('/api/snapshot')).json()
    expect(snap.updates.kind).toBe('recording')
    expect(snap.updates.fresh).toBe(true)
    for (const t of snap.trips) {
      expect(['estimated', 'timetable-only']).toContain(t.state)
      if (t.state === 'estimated') expect(t.updated).toBeTruthy()
      if (t.mode === 'metro') expect(t.state).toBe('timetable-only')
    }
    const drawn = snap.trips.filter((t: { cancelled?: boolean }) => !t.cancelled).length
    expect(Number(await page.locator('[data-vehicles]').getAttribute('data-vehicles'))).toBe(drawn)
  }).toPass({ timeout: 30_000 })
  await expect(page.getByRole('list', { name: 'Data states' })).toBeVisible()
  await expect(page.getByRole('toolbar', { name: 'Map controls' })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: /^Recorded data|Simulated/ })).toHaveCount(0)
  await expect(page.getByText(/live positions aren't connected yet/)).toHaveCount(0)
  await step('estimated and timetable only, counts match')
}
