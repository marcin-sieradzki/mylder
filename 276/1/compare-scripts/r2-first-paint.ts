import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'

export default async ({ page, step, expect }: Journey) => {
  await page.addInitScript(() => {
    const w = window as unknown as { rows: string[]; dialogs: string[] }
    w.rows = []
    w.dialogs = []
    new MutationObserver(() => {
      document.querySelectorAll('[role="dialog"] ul[aria-label] li').forEach((li) => w.rows.push(li.textContent ?? ''))
      document.querySelectorAll('[role="dialog"]').forEach((d) => w.dialogs.push(d.textContent ?? ''))
    }).observe(document, { subtree: true, childList: true, characterData: true })
  })
  let id = ''
  let name = ''
  for (const c of ['30090', '840', '5344', '6584', '8603332']) {
    const a = await (await page.request.get(`/api/stops/${c}`)).json()
    const d = a.departures?.find((x: any) => x.scheduled)
    const t = d?.expected ?? d?.scheduled
    if (t && t - a.fetched >= 180000) { id = c; name = a.stop?.name ?? a.name; break }
  }
  if (!id) throw new Error('precondition: no candidate stop with its first departure 3 minutes away')
  await page.goto(`/en?stop=${id}`)
  const panel = page.getByRole('dialog', { name })
  await expect(panel.getByRole('list', { name: 'Departures' }).getByRole('listitem').first()).toContainText(/\d+ min/)
  await step('first paint settled')
  const { rows, dialogs } = await page.evaluate(() => { const w = window as unknown as { rows: string[]; dialogs: string[] }; return { rows: w.rows, dialogs: w.dialogs } })
  const first = await panel.getByRole('list', { name: 'Departures' }).getByRole('listitem').first().innerText()
  if (/Now/.test(first)) throw new Error('precondition: first departure is now')
  expect(rows.filter((r) => /Now/.test(r) && !/Now/.test(first))).toHaveLength(0)
  expect(dialogs.filter((d) => d.includes('may be out of date'))).toHaveLength(0)
}
