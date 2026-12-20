import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'

export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en?hide=bus,metro,s-tog,train,light-rail&map=17.00/55.68345/12.57180')
  const panel = page.getByRole('dialog', { name: 'Nørreport St.' })
  const box = page.viewportSize()!
  await expect(async () => {
    await page.mouse.click(box.width / 2, box.height / 2)
    await expect(panel).toBeVisible({ timeout: 1500 })
  }).toPass({ timeout: 30000 })
  await expect(panel).toHaveAttribute('data-anchor', 'bottom')
  await expect(panel.getByRole('region', { name: 'At the platforms now' })).toContainText('No vehicle of the types shown')
  await step('tapped stop, all hidden')
  const answer = await (await page.request.get('/api/stops/6584')).json()
  const modes = [...new Set((answer.standing as { mode: string }[]).map((s) => s.mode))]
  if (modes.length === 0) throw new Error('precondition: nothing stands at Nørreport St.')
  const names: Record<string, RegExp> = { bus: /^Bus/, 's-tog': /^S-tog/, train: /^Train/, metro: /^Metro/, 'light-rail': /^Light rail/ }
  for (const m of modes) await page.getByRole('group', { name: 'Filters' }).getByRole('button', { name: names[m] }).click()
  const list = panel.getByRole('list', { name: 'At the platforms now' })
  await expect(list).toHaveCSS('overflow-x', 'auto')
  await expect(list.getByRole('listitem')).toHaveCount(answer.standing.length)
  await expect(panel.getByRole('tablist', { name: 'Departures and arrivals' })).toBeInViewport()
  await step('standing cards')
  await page.goto('/en?stop=6584')
  const p = page.getByRole('dialog', { name: 'Nørreport St.' })
  await p.getByRole('tab', { name: 'Arrivals' }).click()
  await expect(page).toHaveURL(/board=arrivals/)
  await step('in front, arrivals')
  await p.getByRole('list', { name: 'At the platforms now' }).getByRole('button').first().click()
  await expect(page).toHaveURL(/[?&]trip=/)
  await step('card opened vehicle')
}
