import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'

// Pass rule: open About → its data states list Estimated, Timetable only and No signal for vehicles,
// nothing of Live or Ageing vehicles or positions computed by Rejseplanen; aircraft unchanged.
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
  const lists = about.getByRole('list')
  const n = await lists.count()
  let states: string[] | undefined
  for (let i = 0; i < n; i++) {
    const items = (await lists.nth(i).getByRole('listitem').allInnerTexts()).map((t) => t.trim().replace(/\s+/g, ' '))
    console.log(`list ${i}:`, JSON.stringify(items))
    if (items.some((t) => /^Timetable only/.test(t))) states = items
  }
  expect(states, 'a list of data states in About').toBeTruthy()
  expect(states!.map((s) => s.split(/[\s:—–-]/)[0])).toEqual(['Estimated', 'Timetable', 'No'])
  expect(states![0]).toMatch(/^Estimated/)
  expect(states![1]).toMatch(/^Timetable only/)
  expect(states![2]).toMatch(/^No signal/)
  expect(text).not.toMatch(/\bAgeing\b/)
  expect(text).not.toMatch(/computed by Rejseplanen|Rejseplanen computes/i)
  await about.getByRole('list').filter({ hasText: 'Timetable only' }).scrollIntoViewIfNeeded()
  await step('about data states')
  await page.keyboard.press('Escape')
  await expect(about).toBeHidden()
  await page.goto('/da')
  await page.getByRole('button', { name: 'Om Mylder' }).click()
  const om = page.getByRole('dialog', { name: 'Om Mylder' })
  await expect(om).toBeVisible()
  const daText = await om.innerText()
  console.log('ABOUT DA:\n' + daText)
  await om.getByRole('list').filter({ hasText: 'Kun køreplan' }).first().scrollIntoViewIfNeeded()
  await step('om mylder data states')
  const daStates = (await om.getByRole('list').filter({ hasText: 'Kun køreplan' }).first().getByRole('listitem').allInnerTexts()).map((t) => t.trim())
  expect(daStates.length).toBe(3)
  expect(daStates[0]).toMatch(/^Beregnet/)
  expect(daStates[1]).toMatch(/^Kun køreplan/)
  expect(daStates[2]).toMatch(/^Intet signal/)
}
