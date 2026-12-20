import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
import { api, save } from './lib.ts'

export default async ({ page, step, expect }: Journey) => {
  const key = process.env.METRO_KEY!
  const snap = await api(page, '/api/snapshot')
  const trip = snap.trips.find((t: { key: string }) => t.key === key)
  if (!trip) throw new Error(`precondition: ${key} not in the snapshot`)
  await page.goto(`/en?trip=${key}`)
  const panel = page.getByRole('dialog', { name: /to / })
  await expect(panel).toBeVisible()
  await expect(panel).toContainText('Runs to an interval')
  await expect(panel).toContainText('Timetable only')
  await expect(panel).toContainText(/Timetable\s· placed \d\d:\d\d:\d\d/)
  await expect(panel.getByRole('list', { name: 'Stops' }).getByRole('listitem').first()).toBeVisible()
  await step('metro trip')
  await save(import.meta.url, 'metro', panel)
  const bus = process.env.TT_KEY!
  await page.goto(`/en?trip=${bus}`)
  const p2 = page.getByRole('dialog', { name: /to / })
  await expect(p2).toContainText('Timetable only')
  await expect(p2).toContainText('No live positions yet; placed from the timetable.')
  await expect(p2).toContainText(/Timetable\s· placed \d\d:\d\d:\d\d/)
  await expect(p2.getByRole('list', { name: 'Stops' }).getByRole('listitem').first()).toBeVisible()
  await expect(p2.getByRole('list', { name: 'Stops' })).not.toContainText('~')
  await step('timetable-only bus')
  await save(import.meta.url, 'timetable-bus', p2)
}
