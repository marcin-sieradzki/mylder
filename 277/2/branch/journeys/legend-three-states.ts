import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'

// Pass rule: open the map on updates:siri-et → the legend lists Estimated, Timetable only and
// No signal for vehicles (no Live, no Ageing), then Planes; at /da Beregnet, Kun køreplan, Intet signal, Fly.
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible({ timeout: 60_000 })
  const legend = page.getByRole('list', { name: 'Data states' })
  await expect(legend).toBeVisible()
  await step('map with legend')
  const items = (await legend.getByRole('listitem').allInnerTexts()).map((t) => t.trim().replace(/\s+/g, ' '))
  console.log('EN legend items:', JSON.stringify(items))
  await expect(legend.getByRole('listitem')).toHaveText([/^Estimated/, /^Timetable only/, /^No signal/, /^Planes/])
  const text = await legend.innerText()
  expect(text).not.toMatch(/\bLive\b|\bAgeing\b/)
  await legend.screenshot({ path: '.verify/legend-en.png' }).catch(() => {})
  await page.getByRole('navigation', { name: 'Language' }).getByRole('link', { name: 'Dansk' }).click()
  await expect(page).toHaveURL(/\/da/)
  const da = page.getByRole('list', { name: /Datatilstande|Data states|tilstand/i })
  await expect(da).toBeVisible()
  await step('map with legend in Danish')
  const daItems = (await da.getByRole('listitem').allInnerTexts()).map((t) => t.trim().replace(/\s+/g, ' '))
  console.log('DA legend items:', JSON.stringify(daItems))
  await expect(da.getByRole('listitem')).toHaveText([/^Beregnet/, /^Kun køreplan/, /^Intet signal/, /^Fly/])
  expect(await da.innerText()).not.toMatch(/\bLive\b|\bÆldre|\bAldrende|\bForældet/i)
}
