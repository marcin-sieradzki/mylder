import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
import { save } from './lib.ts'

export default async ({ page, step, expect }: Journey) => {
  await expect
    .poll(async () => (await (await page.request.get('/api/snapshot')).json()).fetched, { timeout: 120000 })
    .toBeGreaterThan(Date.parse('2026-10-31T08:21:15Z'))
  await page.goto('/en?stop=5344')
  const f = page.getByRole('dialog', { name: 'Fændediget' })
  const row = f.getByRole('list', { name: 'Departures' }).getByRole('listitem').filter({ hasText: '102A' }).filter({ hasText: '09:40' })
  await expect(row).toContainText('Køge St.')
  await expect(row).toContainText('Cancelled')
  await step('Fændediget 102A cancelled')
  await save(import.meta.url, 'faendediget', f)
  await page.goto('/en?stop=30090')
  const o = page.getByRole('dialog', { name: /Otto Mønsteds Plads/ })
  const deps = o.getByRole('list', { name: 'Departures' })
  await expect(deps.getByRole('listitem').filter({ hasText: 'Lyngby St. (Jernbanepladsen)' }).filter({ hasText: '09:32' })).toContainText('Cancelled')
  await expect(deps.getByRole('listitem').filter({ hasText: 'Kigkurren (Sturlasgade)' }).filter({ hasText: '09:38' })).toContainText('Cancelled')
  await step('Otto Mønsteds Plads 68s cancelled')
  await save(import.meta.url, 'otto', o)
  await page.goto('/en?trip=bus.68.bb4e5908a5.20261031.0916')
  const t = page.getByRole('dialog', { name: /to Lyngby St/ })
  const stops = t.getByRole('list', { name: 'Stops' })
  const skipped = stops.getByRole('listitem').filter({ hasText: 'Otto Mønsteds Plads (Rysensteensgade)' })
  await expect(skipped).toContainText('Cancelled')
  await expect(stops.locator('[data-cancelled]')).toHaveCount(1)
  await step('bus 68 skips Otto Mønsteds Plads')
  await save(import.meta.url, 'bus68', t)
  await page.goto('/da?stop=30090')
  await expect(page.getByRole('dialog', { name: /Otto Mønsteds Plads/ })).toContainText('Aflyst')
  await step('Danish Aflyst')
}
