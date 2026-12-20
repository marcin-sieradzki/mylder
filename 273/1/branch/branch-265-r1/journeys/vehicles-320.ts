import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'

// Pass rule: a rider on a 320 px phone in English opens the Overview's Vehicles tab;
// the Vehicles table fits the sheet and does not scroll sideways.
export default async ({ page, step, expect }: Journey) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/en')
  await expect(page.getByRole('banner').getByText(/^Updated /)).toBeVisible({ timeout: 30000 })
  await step('map loaded at 320')
  const sheet = page.getByRole('dialog', { name: 'Overview' })
  const tab = sheet.getByRole('tab', { name: /^Vehicles/ })
  if (!(await tab.isVisible())) {
    // the sheet starts as a peek on a phone: tap its handle
    const handle = sheet.getByRole('button').first()
    await handle.click()
  }
  await tab.click()
  await expect(page).toHaveURL(/tab=vehicles/)
  const table = sheet.getByRole('table', { name: 'Vehicles' })
  await expect(table).toBeVisible()
  await expect.poll(() => table.getByRole('row').count()).toBeGreaterThan(5)
  await table.getByRole('row').nth(3).scrollIntoViewIfNeeded()
  await step('vehicles tab at 320')
  const report = await table.evaluate((t) => {
    const out: string[] = []
    let el: HTMLElement | null = t as HTMLElement
    while (el && el !== document.body) {
      if (el.scrollWidth > el.clientWidth + 1) {
        const cs = getComputedStyle(el)
        out.push(`${el.tagName}.${el.className.toString().slice(0, 60)} scroll ${el.scrollWidth}>${el.clientWidth} overflow-x ${cs.overflowX}`)
      }
      el = el.parentElement
    }
    const r = t.getBoundingClientRect()
    return { overflow: out, tableRight: r.right, tableWidth: r.width, docScroll: document.documentElement.scrollWidth, vw: window.innerWidth }
  })
  console.log(JSON.stringify(report))
  // try to scroll the table's containers sideways: nothing should move
  const moved = await table.evaluate((t) => {
    let el: HTMLElement | null = t as HTMLElement
    let any = false
    while (el && el !== document.body) {
      const before = el.scrollLeft
      el.scrollLeft = 200
      if (el.scrollLeft !== before) any = true
      el.scrollLeft = before
      el = el.parentElement
    }
    return any
  })
  await step('after sideways check')
  expect(report.overflow, 'containers that scroll sideways').toEqual([])
  expect(moved, 'a container scrolled sideways').toBe(false)
  expect(report.docScroll).toBeLessThanOrEqual(report.vw)
  expect(report.tableRight).toBeLessThanOrEqual(report.vw)
}
