import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'

// Ticket #267: the demo shows Estimated trips with delays and the Latest now pill.
export default async ({ page, step, expect }: Journey) => {
  await page.goto('/mylder/en')
  await expect
    .poll(async () => Number(await page.locator('[data-vehicles]').getAttribute('data-vehicles')), { timeout: 30_000 })
    .toBeGreaterThan(0)
  await expect(page.getByRole('banner').getByText(/^Updated /)).toBeVisible()
  await step('demo map loaded')
  // The trips run at the siri-et recording's clock: 09:00 to 09:57 on 31 October 2026.
  await expect(page.getByRole('banner').getByText(/^Updated 09:[0-5]\d:\d\d$/)).toBeVisible()

  // The legend lists Estimated, a state a rider sees on production with SIRI-ET's delays.
  await expect(page.getByRole('list', { name: 'Data states' })).toContainText('Estimated')

  // The Latest now pill names a trip running late, by its delay.
  const pill = page.getByRole('banner').getByRole('button', { name: /^Latest now \S+ \d+ min late at / })
  // The first snapshot, at 09:00:03, is before most messages: the table fills over the first
  // minutes, as on production's launch on the same recording.
  await step('first minute')
  await expect(pill).toBeVisible({ timeout: 200_000 })
  await expect(pill).toContainText(/\+\d+ min/)
  console.log('pill:', await pill.getAttribute('aria-label') ?? await pill.textContent())
  await step('latest now pill names a late trip')

  await pill.click()
  await expect(page).toHaveURL(/[?&]latest=now(&|$)/)
  const panel = page.getByRole('dialog', { name: 'Latest right now' })
  await expect(panel).toBeVisible()
  const head = panel.getByRole('region', { name: 'The latest trip' })
  await expect(head).toBeVisible()
  await expect(head.locator('.pn-Delay')).toHaveText(/^\+\d+ min/)
  await expect(head.locator('.pn-VehicleDotLabel')).toHaveText(/Estimated/)
  const rows = panel.getByRole('region', { name: 'Next latest' }).getByRole('button')
  await expect(rows).toHaveCount(4)
  await expect(rows.first()).toHaveAccessibleName(/, \d+ min late, next stop /)
  await expect(panel.locator('.pn-SourceLine')).toContainText(/^Of [\d ]+ trips with delays.* Updated 09:[0-5]\d:\d\d$/)
  console.log('source line:', await panel.locator('.pn-SourceLine').textContent())
  await step('latest right now panel, estimated trip with delay')

  // A row's vehicle panel: Estimated, with its delay.
  await rows.first().click()
  await expect(page).toHaveURL(/[?&]trip=/)
  const stops = page.getByRole('list', { name: 'Stops' })
  await expect(stops).toBeVisible()
  const vehicle = page.getByRole('dialog').filter({ has: stops })
  await expect(vehicle).toContainText('Estimated')
  await expect(vehicle.locator('.pn-Delay').first()).toHaveText(/^\+\d+ min/)
  await step('vehicle panel of a late trip, Estimated')

  // The Vehicles list carries Estimated trips too.
  await page.goto('/mylder/en?tab=vehicles')
  const table = page.getByRole('dialog', { name: 'Overview' }).getByRole('table', { name: 'Vehicles' })
  await expect(table).toBeVisible({ timeout: 30_000 })
  await expect(table).toContainText('Estimated', { timeout: 30_000 })
  await step('vehicles list with Estimated trips')
}
