import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'

// Pass rule: open the map, City pulse shows → no "Reporting live" figure (nor its by-mode meters),
// nowhere "Reporting live"; On the move and Average delay stay; the states list only Estimated,
// Timetable only and No signal.
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible({ timeout: 60_000 })
  const sheet = page.getByRole('dialog', { name: 'Overview' })
  await expect(sheet.getByRole('group', { name: 'On the move' })).toBeVisible()
  await step('city pulse')
  const text = await sheet.innerText()
  console.log('PULSE EN:\n' + text)
  await expect(sheet.getByRole('group', { name: 'Average delay' })).toBeVisible()
  await expect(sheet.getByRole('group', { name: /Reporting live/ })).toHaveCount(0)
  await expect(sheet.getByRole('region', { name: /Reporting live/ })).toHaveCount(0)
  expect(text).not.toMatch(/Reporting live/i)
  expect(text).not.toMatch(/Reported this minute/i)
  const sure = sheet.getByRole('list', { name: 'How sure are we?' })
  if (await sure.count()) {
    await sure.scrollIntoViewIfNeeded()
    await step('how sure are we')
    const items = (await sure.getByRole('listitem').allInnerTexts()).map((t) => t.trim().replace(/\s+/g, ' '))
    console.log('HOW SURE:', JSON.stringify(items))
    expect(items.join(' | ')).not.toMatch(/\bLive\b|\bAgeing\b/)
  }
  await page.goto('/da')
  const ark = page.getByRole('dialog', { name: 'Overblik' })
  await expect(ark).toBeVisible({ timeout: 60_000 })
  await step('city pulse in Danish')
  const daText = await ark.innerText()
  console.log('PULSE DA:\n' + daText)
  expect(daText).not.toMatch(/\blive\b/i)
}
