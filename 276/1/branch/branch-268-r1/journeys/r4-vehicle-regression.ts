import type { Journey } from '../../../.claude/skills/verify-mylder/scripts/drive.ts'
import { api } from './lib.ts'

export default async ({ page, step, expect }: Journey) => {
  await page.goto('/en')
  await page.getByRole('dialog', { name: 'Overview' }).getByRole('tab', { name: /^Vehicles/ }).click()
  await page.getByRole('table', { name: 'Vehicles' }).getByRole('link').first().click()
  const fromList = page.getByRole('dialog', { name: / to / })
  await expect(fromList).toBeVisible()
  await expect(page).toHaveURL(/[?&]trip=/)
  await step('from the list')
  await expect(fromList).toContainText('Delay')
  await expect(fromList).toContainText('Last seen')
  await expect(fromList).toContainText('Next stop')
  await expect(fromList.getByRole('list', { name: 'Stops' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(fromList).toBeHidden()
  await expect(page).not.toHaveURL(/trip=/)
  await step('closed')
  // From a dot: an estimated bus underway
  const snap = await api(page, '/api/snapshot')
  const buses = snap.trips.filter((t: any) => t.mode === 'bus' && t.waiting && t.position)
  if (buses.length === 0) throw new Error('precondition: no bus waiting at a stop')
  const box = page.viewportSize()!
  const dot = page.getByRole('dialog', { name: / to / })
  let i = 0
  await expect(async () => {
    const [lat, lon] = buses[i++ % buses.length].position
    await page.goto(`/en?map=17.00/${lat}/${lon}`)
    await expect(page.locator('[data-vehicles]')).not.toHaveAttribute('data-vehicles', '0')
    await page.waitForTimeout(1500)
    await page.mouse.click(box.width / 2, box.height / 2)
    await expect(dot).toBeVisible({ timeout: 1500 })
  }).toPass({ timeout: 60000 })
  await step('from a dot')
  await expect(dot).toContainText(/Timetable and Rejseplanen's delays\s· updated|Timetable\s· placed/)
  await dot.getByRole('button', { name: 'Follow' }).click()
  await dot.getByRole('button', { name: 'Show whole line' }).click()
  const chip = page.getByRole('button', { name: /^Showing: line .* · Clear$/ })
  await expect(chip).toBeVisible()
  await step('whole line')
  await chip.click()
  await expect(chip).toBeHidden()
  // Passed call
  const passed = snap.trips.find((t: any) => t.mode === 'bus' && t.state === 'estimated' && typeof t.passed === 'number' && t.passed > 2)
  const ans = await api(page, `/api/trips/${passed.key}`)
  const calls = ans.calls ?? ans.trip?.calls
  await page.goto(`/en?trip=${passed.key}`)
  const pp = page.getByRole('dialog', { name: / to / })
  await expect(pp).toContainText('Next stop')
  await step('passed-call trip')
  const text = await pp.innerText()
  const nextLine = text.split('\n').findIndex((l) => l.trim() === 'Next stop')
  const nextName = text.split('\n').slice(nextLine + 1).find((l) => l.trim())!.trim()
  const after = calls.filter((c: any) => c.index > passed.passed).map((c: any) => c.name)
  expect(after).toContain(nextName)
  // Missing
  await page.goto('/en?trip=nothing')
  await expect(page.getByRole('dialog', { name: 'Trip not found' })).toBeVisible()
  await step('trip not found')
}
