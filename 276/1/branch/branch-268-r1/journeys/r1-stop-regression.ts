import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
import { api } from './lib.ts'

export default async ({ page, step, expect }: Journey) => {
  // Standing
  const answer = await api(page, '/api/stops/6584')
  const standing = answer.standing as { mode: string; line: string; headsign: string }[]
  await page.goto('/en?stop=6584')
  const panel = page.getByRole('dialog', { name: 'Nørreport St.' })
  const region = panel.getByRole('region', { name: 'At the platforms now' })
  await expect(panel.getByRole('list', { name: 'Departures' })).toContainText(/\d+ min/)
  await step('standing')
  if (standing.length === 0) throw new Error('precondition: nothing stands at Nørreport St. now')
  await expect(region.getByRole('listitem')).toHaveCount(Math.min(4, standing.length))
  const btn = region.getByRole('button').first()
  await btn.click()
  await expect(page).toHaveURL(/[?&]trip=/)
  await expect(page).not.toHaveURL(/stop=/)
  await expect(page.getByRole('dialog', { name: / to /i })).toBeVisible()
  await step('standing trip opened')
  // None standing
  await page.goto('/en?stop=6584&hide=bus,s-tog,train')
  const p2 = page.getByRole('dialog', { name: 'Nørreport St.' })
  await expect(p2.getByRole('region', { name: 'At the platforms now' })).toContainText(
    'No vehicle of the types shown is standing at the platforms now.',
  )
  await step('none standing')
  // Arrivals by link and keys
  await page.goto('/en?stop=840&board=arrivals')
  const t = page.getByRole('dialog', { name: 'Tårnby St.' })
  await expect(t.getByRole('list', { name: 'Arrivals' })).toContainText('From ')
  await expect(t.getByRole('list', { name: 'Arrivals' }).getByRole('button', { name: / from /i }).first()).toBeVisible()
  await step('arrivals by link')
  await t.getByRole('tab', { name: 'Arrivals' }).focus()
  await page.keyboard.press('ArrowLeft')
  await expect(t.getByRole('tab', { name: 'Departures' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).not.toHaveURL(/board=/)
  await step('departures by keys')
  // No arrivals
  await page.goto('/en?stop=6584&board=arrivals&hide=bus,metro,s-tog,train,light-rail')
  await expect(page.getByRole('dialog', { name: 'Nørreport St.' })).toContainText(
    'No arrivals in the next 30 minutes for the vehicle types shown.',
  )
  await step('no arrivals')
  // Language switch keeps the panel
  await page.goto('/en?stop=6584')
  await expect(page.getByRole('dialog', { name: 'Nørreport St.' }).getByRole('list', { name: 'Departures' })).toBeVisible()
  await page.getByRole('navigation', { name: 'Language' }).getByRole('link', { name: 'Dansk' }).click()
  await expect(page.getByRole('dialog', { name: 'Nørreport St.' }).getByRole('list', { name: 'Afgange' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'da')
  await step('Danish kept the panel')
  // Missing
  await page.goto('/en?stop=nowhere')
  await expect(page.getByRole('dialog', { name: 'Stop not found' })).toBeVisible()
  await step('stop not found')
}
