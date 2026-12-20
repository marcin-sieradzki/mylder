import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
import { save } from './lib.ts'

export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en?stop=8603332')
  const panel = page.getByRole('dialog', { name: 'Gammel Strand St.' })
  const deps = panel.getByRole('list', { name: 'Departures' })
  await expect(deps.getByRole('listitem').first()).toBeVisible()
  await expect(deps).toContainText('M3')
  await expect(deps).toContainText('M4')
  await expect(deps).toContainText(/Every \d+ min/)
  await expect(deps).toContainText('Metro: planned times')
  await step('Gammel Strand departures')
  await save(import.meta.url, 'metro-departures', panel)
  await panel.getByRole('tab', { name: 'Arrivals' }).click()
  const arr = panel.getByRole('list', { name: 'Arrivals' })
  await expect(arr).toContainText(/From .*Every \d+ min/)
  await step('Gammel Strand arrivals')
  await save(import.meta.url, 'metro-arrivals', panel)

  await page.goto('/da?stop=6584')
  const da = page.getByRole('dialog', { name: 'Nørreport St.' })
  await expect(da.getByRole('list', { name: 'Afgange' }).getByRole('listitem').first()).toBeVisible()
  await expect(da.getByRole('list', { name: 'Afgange' })).toContainText(/\d+ min/)
  await expect(da).toContainText(
    'Nedtællinger bruger køreplanen, rykket med Rejseplanens forsinkelse, hvor en tur har en; resten bruger køreplanen alene.',
  )
  await expect(da).toContainText(/Køreplan og Rejseplanens forsinkelser\s· opdateret \d\d:\d\d:\d\d/)
  await step('Nørreport in Danish')
  await save(import.meta.url, 'da-departures', da)
  await da.getByRole('tab', { name: 'Ankomster' }).click()
  await expect(da.getByRole('list', { name: 'Ankomster' })).toContainText('Fra ')
  await step('Nørreport arrivals in Danish')
  await save(import.meta.url, 'da-arrivals', da)
}
