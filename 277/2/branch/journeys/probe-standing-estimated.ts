import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
// Probe 2: an Estimated trip Waiting at its first stop with time to go; is it listed under At the platforms now there?
export default async ({ page, step, expect }: Journey) => {
  const snap = await (await page.request.get('/api/snapshot')).json()
  const ws = snap.trips.filter((t: { waiting?: boolean; state: string; next: { time: number }[] }) => t.waiting && t.state === 'estimated' && t.next[0].time > snap.fetched + 40_000)
  console.log('fetched', new Date(snap.fetched).toISOString(), 'candidates', ws.map((w: { key: string }) => w.key).join(' '))
  expect(ws.length, 'an Estimated trip waiting with 40 s+ to go').toBeGreaterThan(0)
  for (const w of ws.slice(0, 3)) {
    await page.goto(`/en?stop=${w.next[0].stop}`)
    const region = page.getByRole('region', { name: 'At the platforms now' })
    await expect(region).toBeVisible({ timeout: 60_000 })
    await page.waitForTimeout(1500)
    const txt = (await region.innerText()).replace(/\n/g, ' | ')
    const dep = (await page.getByRole('list', { name: 'Departures' }).innerText().catch(() => '')).replace(/\n/g, ' | ').slice(0, 400)
    console.log(`TRIP ${w.key} ${w.state} delay=${w.delay} first=${w.next[0].stop} expected ${new Date(w.next[0].time).toISOString()} listed=${txt.includes(w.headsign)}\n  REGION ${txt}\n  DEPS ${dep}`)
    await step(`stop ${w.next[0].stop}`)
  }
}
