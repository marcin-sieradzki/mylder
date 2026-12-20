import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// vehicle-detail: With SIRI-ET's delays.
export default async ({ page, step, expect }: Journey) => {
  const snap = await (await page.request.get('/api/snapshot')).json()
  const bus = snap.trips.find((t: any) => t.mode === 'bus' && t.state === 'estimated' && t.delay >= 120 && !t.cancelled)
  expect(bus, 'an estimated bus with 2+ min delay').toBeTruthy()
  await page.goto(`/en?tab=vehicles`)
  const table = page.getByRole('dialog', { name: 'Overview' }).getByRole('table', { name: 'Vehicles' })
  await expect(table).toBeVisible()
  await step('vehicles list')
  await page.goto(`/en?trip=${encodeURIComponent(bus.key)}`)
  const panel = page.getByRole('dialog', { name: new RegExp(`to ${bus.headsign.replace(/[()]/g, '.')}`) })
  await expect(panel).toBeVisible()
  await expect(panel).toContainText('Estimated')
  await expect(panel).toContainText(/Estimated from passed stops and the timetable, delay \+\d+ min; not GPS/)
  await expect(panel.locator('.pn-Delay').first()).toContainText(/^\+\d+ min/)
  await expect(panel).toContainText(/Timetable and Rejseplanen's delays\W+updated \d\d:\d\d:\d\d/)
  await expect(panel).not.toContainText('No live positions yet')
  await step('estimated bus panel')
}
