import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// Probe: every bus Waiting at its first stop, Estimated or not; is it listed under At the platforms now there?
export default async ({ page, step, expect }: Journey) => {
  const snap = await (await page.request.get('/api/snapshot')).json()
  console.log('fetched', new Date(snap.fetched).toISOString())
  const waiting = snap.trips.filter((t: { waiting?: boolean; mode: string }) => t.waiting && t.mode === 'bus').slice(0, 6)
  for (const w of waiting) {
    await page.goto(`/en?stop=${w.next[0].stop}`)
    const region = page.getByRole('region', { name: 'At the platforms now' })
    await expect(region).toBeVisible({ timeout: 60_000 })
    await page.waitForTimeout(1500)
    const name = await page.getByRole('dialog').filter({ has: region }).getAttribute('aria-label').catch(() => '')
    const txt = (await region.innerText()).replace(/\n/g, ' | ')
    const dep = (await page.getByRole('list', { name: 'Departures' }).innerText().catch(() => '')).replace(/\n/g, ' | ').slice(0, 300)
    console.log(`TRIP ${w.key} ${w.state} delay=${w.delay} first=${w.next[0].stop} at ${new Date(w.next[0].time).toISOString()} listed=${txt.includes(w.headsign)}\n  REGION ${txt}\n  DEPS ${dep}`)
    await step(`stop ${w.next[0].stop}`)
  }
}
