import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// Regression Danish on a phone: the lists wrap inside the sheet with no sideways scroll (the A train's seven stations).
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/da?tab=disruptions')
  const sheet = page.getByRole('dialog', { name: 'Overblik' })
  const panel = sheet.getByRole('tabpanel')
  await expect(panel).toContainText(/Rejseplanens aflysninger · opdateret \d\d:\d\d/, { timeout: 60_000 })
  await expect(panel.getByRole('list', { name: 'Ture der springer stop over' })).toBeVisible()
  const text = await panel.innerText()
  console.log(text)
  const a = panel.getByRole('listitem').filter({ hasText: /Køge St\./ }).filter({ hasText: /Stopper ikke ved .*, .* og / }).first()
  await expect(a).toBeVisible()
  await a.scrollIntoViewIfNeeded()
  const over = await page.evaluate(() => {
    const els = [document.documentElement, ...Array.from(document.querySelectorAll('[role="dialog"], [role="tabpanel"]'))] as HTMLElement[]
    return els.map((e) => ({ tag: e.getAttribute('aria-label') ?? e.tagName, sw: e.scrollWidth, cw: e.clientWidth }))
  })
  console.log('WIDTHS', JSON.stringify(over))
  for (const o of over) expect(o.sw, `${o.tag} scrolls sideways`).toBeLessThanOrEqual(o.cw + 1)
  const box = await a.boundingBox()
  const vw = page.viewportSize()!.width
  expect(box!.x + box!.width).toBeLessThanOrEqual(vw)
  await step('a train row wraps on a phone')
}
