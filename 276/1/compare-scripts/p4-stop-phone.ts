import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
import { save } from './lib.ts'

export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en?stop=6584')
  const panel = page.getByRole('dialog', { name: 'Nørreport St.' })
  await expect(panel).toHaveAttribute('data-anchor', 'bottom')
  await expect(panel.getByRole('tablist', { name: 'Departures and arrivals' })).toBeInViewport()
  await expect(panel.getByRole('list', { name: 'Departures' })).toContainText(/\d+ min/)
  await step('Nørreport sheet at peek')
  await panel.getByRole('tab', { name: 'Arrivals' }).click()
  await expect(page).toHaveURL(/board=arrivals/)
  await expect(panel.getByRole('list', { name: 'Arrivals' })).toContainText(/\d+ min/)
  await step('arrivals on phone')
  const source = panel.getByText(/Timetable and Rejseplanen's delays\s· updated/)
  await source.scrollIntoViewIfNeeded()
  await expect(source).toBeVisible()
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
  expect(sideways).toBe(false)
  await step('source line on phone')
  await save(import.meta.url, 'arrivals', panel)
}
