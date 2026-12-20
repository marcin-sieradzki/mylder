import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en?map=16.00/55.62986/12.60210')
  await expect(page.getByRole('banner').getByText(/^Updated /)).toBeVisible({ timeout: 30000 })
  await step('at Tårnby St.')
  const vp = page.viewportSize()!
  const panel = page.getByRole('dialog', { name: 'Tårnby St.' })
  await expect(async () => {
    await page.mouse.click(vp.width / 2, vp.height / 2)
    await expect(panel).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 40000 })
  await expect(page).toHaveURL(/stop=840/)
  await expect(panel.getByRole('tablist', { name: 'Departures and arrivals' })).toBeVisible()
  await expect(panel.getByRole('tab', { name: 'Departures' })).toHaveAttribute('aria-selected', 'true')
  await expect(panel.getByRole('list', { name: 'Departures' }).getByRole('listitem').first()).toBeVisible()
  await step('Tårnby St. panel')
  // standing at Nørreport
  const urls: string[] = []
  page.on('request', (r) => urls.push(r.url()))
  await page.goto('/en?stop=6584')
  const n = page.getByRole('dialog', { name: 'Nørreport St.' })
  await expect(n).toBeVisible({ timeout: 20000 })
  const region = n.getByRole('region', { name: 'At the platforms now' })
  await expect(region).toBeVisible()
  await step('Nørreport St.')
  expect(urls.some((u) => u.endsWith('/arrivals'))).toBe(false)
  const deps = n.getByRole('list', { name: 'Departures' })
  await expect(deps.getByRole('listitem').first()).toBeVisible()
  await expect(n).toContainText("Countdowns use the timetable, moved by Rejseplanen's delay where a trip has one; the rest use the timetable alone.")
  await expect(n).toContainText(/Timetable and Rejseplanen's delays\s·\supdated\s\d\d:\d\d:\d\d/)
  await expect(n).not.toContainText("live times aren't connected yet")
  const txt = (await deps.textContent()) ?? ''
  expect(txt).toMatch(/Estimated|Timetable only/)
  await n.getByRole('tab', { name: 'Arrivals' }).click()
  await expect(page).toHaveURL(/stop=6584&board=arrivals/)
  const arr = n.getByRole('tabpanel', { name: 'Arrivals' }).getByRole('list', { name: 'Arrivals' })
  await expect(arr.getByRole('listitem').first()).toBeVisible()
  await expect(arr).toContainText('From ')
  await step('Nørreport arrivals')
  await n.getByRole('tab', { name: 'Departures' }).click()
  await expect(page).not.toHaveURL(/board=/)
  // standing row opens trip
  const btn = region.getByRole('button').first()
  if (await btn.count()) {
    await btn.click()
    await expect(page).toHaveURL(/trip=/)
    await step('standing row opened trip')
  } else {
    await step('nothing standing at nørreport now')
  }
  await page.goto('/en?stop=8603332&board=arrivals')
  const g = page.getByRole('dialog', { name: /Gammel Strand/ })
  await expect(g).toBeVisible({ timeout: 20000 })
  await expect(g).toContainText(/M3|M4/)
  await expect(g).toContainText('Metro: planned times')
  await expect(g).toContainText(/Every \d+ min/)
  await step('Gammel Strand metro arrivals')
  await page.goto('/en?stop=nowhere')
  await expect(page.getByRole('dialog', { name: 'Stop not found' })).toBeVisible({ timeout: 20000 })
  await step('stop not found')
}
