import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'

// Ticket #267: the demo's planes keep looping the recorded aircraft (18 answers 10 s apart, 3 min).
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/mylder/en')
  const map = page.locator('[data-aircraft]')
  const drawn = async () => Number(await map.getAttribute('data-aircraft'))
  await expect.poll(drawn, { timeout: 30_000 }).toBeGreaterThan(0)
  const planes = page.getByRole('group', { name: 'Filters' }).getByRole('button', { name: /^Planes/ })
  await expect(planes).toHaveText(/^Planes \d+$/)
  await expect(page.getByRole('status').filter({ hasText: /^Planes:/ })).toHaveText('Planes: recorded adsb.lol data.')
  await step('planes drawn at start')
  const samples: string[] = []
  const t0 = Date.now()
  // Sample past the end of the recording's 3 minutes, into its second pass.
  while (Date.now() - t0 < 230_000) {
    samples.push(`${Math.round((Date.now() - t0) / 1000)}s: drawn ${await drawn()}, chip "${await planes.textContent()}"`)
    if (Math.abs(Date.now() - t0 - 180_000) < 5_000) await step('planes at the 3 minute mark')
    await page.waitForTimeout(10_000)
  }
  console.log(samples.join('\n'))
  await expect.poll(drawn).toBeGreaterThan(0)
  await expect(planes).toHaveText(/^Planes [1-9]\d*$/)
  await step('planes still drawn in the second pass')
}
