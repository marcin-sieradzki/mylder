import { expect, savedMinute, serveSavedMinute, serveSavedTrip, test } from './recording'

// Opening a vehicle: a tap on its dot opens its detail, which the address keeps through a reload,
// and Esc closes it. The page sees the SIRI-ET recording's saved minute of 09:22, and the trip
// route's answer saved with it.

interface Trip {
  key: string
  position: [number, number]
  cancelled?: true
}
const minute = savedMinute() as { trips: Trip[] }
/** Every vehicle of the minute but the cancelled ones, which the map leaves out. */
const DRAWN = String(minute.trips.filter((trip) => !trip.cancelled).length)
/** Bus 68 to Lyngby St., 1 min early, with no other dot within 800 m. */
const BUS_68 = minute.trips.find((trip) => trip.key === 'bus.68.bb4e5908a5.20261031.0916')!

test("a tap on a dot opens its vehicle's detail, which the address keeps", async ({ page }) => {
  await serveSavedMinute(page)
  await serveSavedTrip(page, BUS_68.key)
  const [lat, lon] = BUS_68.position
  await page.goto(`/en?map=14.00/${lat.toFixed(5)}/${lon.toFixed(5)}`)
  await expect(page.locator('[data-vehicles]')).toHaveAttribute('data-vehicles', DRAWN)
  const { width, height } = page.viewportSize()!
  const panel = page.getByRole('dialog', { name: /to Lyngby St\. \(Jernbanepladsen\)/ })
  // The dot moves on between frames, and a busy machine may draw it late; tap until it opens.
  await expect(async () => {
    await page.mouse.click(width / 2 + 4, height / 2 - 4)
    await expect(panel).toBeVisible({ timeout: 1_000 })
  }).toPass()
  await expect(page).toHaveURL(new RegExp(`[?&]trip=${BUS_68.key.replaceAll('.', '\\.')}(&|$)`))
  await expect(panel).toContainText('Bus')
  await expect(panel).toContainText('Estimated')
  await expect(panel.getByRole('list', { name: 'Stops' })).toBeVisible()
  await expect(panel).toContainText("Timetable and Rejseplanen's delays")

  await page.reload()
  await expect(panel.getByRole('list', { name: 'Stops' })).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await expect(page).not.toHaveURL(/trip=/)
})

test('an unknown trip in the address opens as not found', async ({ page }) => {
  await page.goto('/en?trip=nothing')
  await expect(page.getByRole('dialog', { name: 'Trip not found' })).toBeVisible()
})
