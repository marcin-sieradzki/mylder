import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// Pass rule 2 (#269): on updates:siri-et the Disruptions tab, About and the snapshot carry no Rejseplanen
// disruption message, message card, message copy or himsearch-backed route; no empty messages section.
export default async ({ page, step, expect }: Journey) => {
  const urls: string[] = []
  page.on('request', (r) => urls.push(r.url()))
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)).toBeVisible({ timeout: 60_000 })
  await step('map loaded')
  const sheet = page.getByRole('dialog', { name: 'Overview' })
  await sheet.getByRole('tab', { name: /^Disruptions/ }).click()
  await expect(page).toHaveURL(/tab=disruptions/)
  const panel = sheet.getByRole('tabpanel', { name: /^Disruptions/ })
  await expect(panel).toBeVisible()
  await page.waitForTimeout(2000)
  const text = await panel.innerText()
  console.log('TAB:\n' + text)
  await step('disruptions tab')
  for (const s of ['Active now', 'Later', 'Messages from Rejseplanen', 'Disruption messages', "isn't connected yet", 'live connection', 'Show on map', 'not fetched yet', 'No answer from Rejseplanen']) {
    expect(text, `tab must not say "${s}"`).not.toContain(s)
  }
  await expect(panel.getByRole('list', { name: 'Active now' })).toHaveCount(0)
  await expect(panel.getByRole('list', { name: 'Later' })).toHaveCount(0)
  await expect(panel.getByRole('button', { name: 'Show on map' })).toHaveCount(0)
  // Something is in the tab: a list, the none line or the source line, never an empty section.
  expect(text.trim().length, 'tab not empty').toBeGreaterThan(0)
  await expect(panel).toContainText(/Rejseplanen's cancellations · updated \d\d:\d\d|No trip or stop is cancelled now\./)
  const snap = await (await page.request.get('/api/snapshot')).json()
  console.log('SNAPSHOT KEYS', Object.keys(snap).join(','))
  expect(Object.keys(snap), 'snapshot has no disruptions summary').not.toContain('disruptions')
  const dis = await page.request.get('/api/disruptions')
  console.log('/api/disruptions status', dis.status())
  expect(dis.status(), '/api/disruptions route gone').toBe(404)
  // Wait past one poll so any periodic message fetch would show.
  await page.waitForTimeout(65_000)
  const apiPaths = [...new Set(urls.filter((u) => u.includes('/api/')).map((u) => new URL(u).pathname))]
  console.log('API PATHS', JSON.stringify(apiPaths))
  expect(apiPaths.filter((p) => /disruption|himsearch/i.test(p))).toEqual([])
  await step('after a poll')
  await page.getByRole('button', { name: 'About Mylder' }).click()
  const about = page.getByRole('dialog', { name: 'About Mylder' })
  await expect(about).toBeVisible()
  const aboutText = await about.innerText()
  console.log('ABOUT:\n' + aboutText)
  expect(aboutText, "About lists no Disruptions fact or message copy").not.toMatch(/Disruption|himsearch/i)
  await expect(about).toContainText('Delays and cancellations: Rejsekort & Rejseplan A/S, through Rejseplanen\'s SIRI-ET.')
  await step('about')
  await page.keyboard.press('Escape')
  await page.goto('/da?tab=disruptions')
  const daSheet = page.getByRole('dialog', { name: 'Overblik' })
  await expect(daSheet).toBeVisible({ timeout: 60_000 })
  const daPanel = daSheet.getByRole('tabpanel')
  await page.waitForTimeout(2000)
  const daText = await daPanel.innerText()
  console.log('DA TAB:\n' + daText)
  for (const s of ['Aktuelle nu', 'Senere', 'Driftsmeddelelser', 'Meddelelser fra Rejseplanen', 'Vis på kort', 'ikke koblet på']) {
    expect(daText, `da tab must not say "${s}"`).not.toContain(s)
  }
  await expect(daPanel).toContainText(/Rejseplanens aflysninger · opdateret \d\d:\d\d|aflyst/i)
  await step('danish tab')
}
