import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
import { save } from './lib.ts'

export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en?map=16.00/55.62986/12.60210')
  await expect(page.locator('[data-vehicles]')).not.toHaveAttribute('data-vehicles', '0')
  await step('map at Tårnby St.')
  const panel = page.getByRole('dialog', { name: 'Tårnby St.' })
  const box = page.viewportSize()!
  await expect(async () => {
    await page.mouse.click(box.width / 2, box.height / 2)
    await expect(panel).toBeVisible({ timeout: 1500 })
  }).toPass({ timeout: 30000 })
  await expect(page).toHaveURL(/[?&]stop=840/)
  await expect(panel.getByRole('list', { name: 'Departures' }).getByRole('listitem').first()).toBeVisible()
  await expect(panel.getByRole('list', { name: 'Departures' })).toContainText(/\d+ min|Now/)
  await step('Tårnby St. open')
  await expect(panel).toContainText(/Timetable and Rejseplanen's delays\s· updated \d\d:\d\d:\d\d/)
  await save(import.meta.url, 'departures', panel)
  await panel.getByRole('tab', { name: 'Arrivals' }).click()
  await expect(panel.getByRole('list', { name: 'Arrivals' }).getByRole('listitem').first()).toBeVisible()
  await expect(panel.getByRole('list', { name: 'Arrivals' })).toContainText(/\d+ min|Now/)
  await step('Tårnby arrivals')
  await save(import.meta.url, 'arrivals', panel)
}
