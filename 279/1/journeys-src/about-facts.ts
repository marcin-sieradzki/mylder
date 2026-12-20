import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'

// Pass rule (#271): open About → its "This page" facts hold no Positions, Rejseplanen's realtime,
// Data budget, Calls this month or Disruptions fact; the data states are Estimated, Timetable only
// and No signal; Source and the rest stay. Same in Danish.
const GONE_EN = ['Positions', "Rejseplanen's realtime", 'Data budget', 'Calls this month', 'Disruptions']
const GONE_DA = ['Positioner', 'Rejseplanens realtid', 'Databudget', 'Kald denne måned', 'Driftsforstyrrelser']
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible({ timeout: 60_000 })
  await step('map loaded')
  await page.getByRole('button', { name: 'About Mylder' }).click()
  const about = page.getByRole('dialog', { name: 'About Mylder' })
  await expect(about).toBeVisible()
  await step('about open')
  const text = await about.innerText()
  console.log('ABOUT EN:\n' + text)
  const terms = (await about.locator('dt').allInnerTexts()).map((t) => t.trim())
  console.log('FACT TERMS EN', JSON.stringify(terms))
  expect(terms).toContain('Source')
  for (const g of GONE_EN) expect(terms, `no ${g} fact`).not.toContain(g)
  expect(text).not.toMatch(/No position calls|Not connected yet|Calls this month|Data budget/)
  const states = (await about.getByRole('list').filter({ hasText: 'Timetable only' }).first().getByRole('listitem').allInnerTexts()).map((t) => t.trim())
  expect(states.length).toBe(3)
  expect(states[0]).toMatch(/^Estimated/); expect(states[1]).toMatch(/^Timetable only/); expect(states[2]).toMatch(/^No signal/)
  await about.locator('dt').filter({ hasText: /^Source$/ }).scrollIntoViewIfNeeded()
  await step('about this page facts')
  await page.keyboard.press('Escape')
  await expect(about).toBeHidden()
  await page.goto('/da')
  await page.getByRole('button', { name: 'Om Mylder' }).click()
  const om = page.getByRole('dialog', { name: 'Om Mylder' })
  await expect(om).toBeVisible({ timeout: 60_000 })
  const daText = await om.innerText()
  console.log('ABOUT DA:\n' + daText)
  const daTerms = (await om.locator('dt').allInnerTexts()).map((t) => t.trim())
  console.log('FACT TERMS DA', JSON.stringify(daTerms))
  for (const g of GONE_DA) expect(daTerms, `no ${g} fact`).not.toContain(g)
  expect(daText).not.toMatch(/Ingen positionskald|Ikke koblet på endnu|Kald denne måned/)
  await om.locator('dt').first().scrollIntoViewIfNeeded()
  await step('om mylder facts')
}
