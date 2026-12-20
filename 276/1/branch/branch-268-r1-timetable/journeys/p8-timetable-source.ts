import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
import { api, save } from './lib.ts'

export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en?map=17.00/55.67259/12.56661')
  const panel = page.getByRole('dialog', { name: 'Hovedbanegården, Tivoli' })
  const box = page.viewportSize()!
  await expect(async () => {
    await page.mouse.click(box.width / 2, box.height / 2)
    await expect(panel).toBeVisible({ timeout: 1500 })
  }).toPass({ timeout: 30000 })
  await expect(page).toHaveURL(/[?&]stop=10842/)
  const deps = panel.getByRole('list', { name: 'Departures' })
  await expect(deps).toContainText(/\d+ min/)
  await step('Hovedbanegården, Tivoli')
  for (const row of await deps.getByRole('listitem').allInnerTexts()) {
    expect(row).toContain('Timetable only')
    expect(row).not.toMatch(/~\d\d:\d\d/)
  }
  await expect(panel).toContainText("Countdowns use the timetable alone; live times aren't connected yet.")
  await expect(panel).toContainText(/Timetable\s· \d\d:\d\d:\d\d/)
  await expect(panel).not.toContainText(/Rejseplanen|From the timetable|Timetable and positions/)
  await save(import.meta.url, 'tivoli-departures', panel)
  await panel.getByRole('tab', { name: 'Arrivals' }).click()
  await expect(panel.getByRole('list', { name: 'Arrivals' })).toContainText('From ')
  await step('Tivoli arrivals')
  await save(import.meta.url, 'tivoli-arrivals', panel)
  await page.goto('/en?stop=8603332')
  const g = page.getByRole('dialog', { name: 'Gammel Strand St.' })
  await expect(g.getByRole('list', { name: 'Departures' })).toContainText(/Every \d+ min/)
  await expect(g.getByRole('list', { name: 'Departures' })).toContainText('Metro: planned times')
  await step('Gammel Strand')
  await page.goto('/da?stop=10842')
  const da = page.getByRole('dialog', { name: 'Hovedbanegården, Tivoli' })
  await expect(da).toContainText('Nedtællinger bruger kun køreplanen; realtiden er ikke koblet på endnu.')
  await expect(da).toContainText(/Køreplan\s· \d\d:\d\d:\d\d/)
  await step('Danish')
  // A bus underway
  const snap = await api(page, '/api/snapshot')
  const bus = snap.trips.find((t: any) => t.mode === 'bus' && !t.waiting && t.position)
  await page.goto(`/en?trip=${bus.key}`)
  const t = page.getByRole('dialog', { name: / to / })
  await expect(t).toContainText('Timetable only')
  await expect(t).toContainText('No live positions yet; placed from the timetable.')
  await expect(t).toContainText(/Timetable\s· placed \d\d:\d\d:\d\d/)
  const stops = t.getByRole('list', { name: 'Stops' })
  await expect(stops.getByRole('listitem').first()).toBeVisible()
  await expect(stops).not.toContainText('~')
  await expect(t).not.toContainText(/Rejseplanen|times from the timetable|From the timetable/)
  await step('timetable bus')
  await save(import.meta.url, 'bus', t)
}
