import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
import { save } from './lib.ts'

export default async ({ page, step, expect }: Journey) => {
  const urls: string[] = []
  page.on('request', (r) => urls.push(r.url()))
  await page.goto('/en?stop=6584')
  const panel = page.getByRole('dialog', { name: 'Nørreport St.' })
  await expect(panel).toBeVisible()
  const deps = panel.getByRole('list', { name: 'Departures' })
  await expect(deps.getByRole('listitem').first()).toBeVisible()
  await expect(deps).toContainText(/\d+ min/)
  await expect(panel.getByRole('tab', { name: 'Departures' })).toHaveAttribute('aria-selected', 'true')
  await step('departures')
  await expect(panel).toContainText(
    "Countdowns use the timetable, moved by Rejseplanen's delay where a trip has one; the rest use the timetable alone.",
  )
  await expect(panel).toContainText(/Timetable and Rejseplanen's delays\s· updated \d\d:\d\d:\d\d/)
  await expect(panel).not.toContainText("live times aren't connected yet")
  await expect(panel).not.toContainText(/Rejseplanen\s· (departures|arrivals)|From the timetable|Timetable and positions/)
  await expect(deps).toContainText('Every')
  await expect(deps).toContainText('Metro: planned times')
  await expect(deps).toContainText('Estimated')
  await expect(deps).toContainText('Timetable only')
  await save(import.meta.url, 'departures', panel)
  expect(urls.filter((u) => u.endsWith('/arrivals'))).toHaveLength(0)
  await panel.getByRole('tab', { name: 'Arrivals' }).click()
  await expect(page).toHaveURL(/\?stop=6584&board=arrivals/)
  const arr = panel.getByRole('tabpanel', { name: 'Arrivals' }).getByRole('list', { name: 'Arrivals' })
  await expect(arr.getByRole('listitem').first()).toBeVisible()
  await expect(arr).toContainText(/\d+ min/)
  await expect(arr).toContainText('From ')
  await step('arrivals')
  expect(urls.filter((u) => u.includes('/api/stops/6584/arrivals'))).toHaveLength(1)
  await expect(panel).toContainText(/Timetable and Rejseplanen's delays\s· updated \d\d:\d\d:\d\d/)
  await save(import.meta.url, 'arrivals', panel)
  await panel.getByRole('tab', { name: 'Departures' }).click()
  await expect(page).not.toHaveURL(/board=/)
  await expect(panel.getByRole('list', { name: 'Departures' })).toBeVisible()
  await step('back to departures')
}
