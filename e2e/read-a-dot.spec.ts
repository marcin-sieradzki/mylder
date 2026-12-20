import { expect, savedMinute, serveSavedMinute, test } from './recording'

// Reading the map: a dot's card, the legend, the controls and the credit, on the SIRI-ET
// recording's saved minute of 09:22, served at the moment it was fetched so every dot is where the
// snapshot put it.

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

test("a pointer within 12 px of a dot's centre opens its card", async ({ page }) => {
  await serveSavedMinute(page)
  const [lat, lon] = BUS_68.position
  await page.goto(`/en?map=14.00/${lat.toFixed(5)}/${lon.toFixed(5)}`)
  await expect(page.locator('[data-vehicles]')).toHaveAttribute('data-vehicles', DRAWN)
  const { width, height } = page.viewportSize()!
  const card = page.getByRole('tooltip')
  // The bus runs on from the map's centre, a few px a second; point until the card opens.
  await expect(async () => {
    await page.mouse.move(width / 2 + 200, height / 2 + 200)
    await page.mouse.move(width / 2 + 8, height / 2 - 8)
    await expect(card).toContainText('Bus 68 to Lyngby St. (Jernbanepladsen)', { timeout: 1_000 })
  }).toPass()
  await expect(card).toContainText('Estimated from stops and timetable, not GPS')
  await page.mouse.move(width / 2 + 200, height / 2 + 200)
  await expect(card).toBeHidden()
})

test('the legend, the controls and the credit show on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/en')
  await expect(page.getByRole('list', { name: 'Data states' })).toBeVisible()
  await expect(page.getByRole('toolbar', { name: 'Map controls' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
  for (const name of [
    'Rejseplanen',
    'CC BY 4.0',
    '© adsb.lol contributors',
    'ODbL',
    '© OpenStreetMap contributors',
    '© OpenMapTiles',
    'OpenFreeMap',
  ])
    await expect(page.getByRole('link', { name })).toBeVisible()
  // MapLibre's own credit has given way to the corner credit.
  await expect(page.locator('.maplibregl-ctrl-attrib')).toHaveCount(0)
})

test('the keys zoom the map', async ({ page }) => {
  await page.goto('/en')
  const scale = page.getByText(/\d+\s(m|km)$/)
  await expect(scale).toBeVisible()
  const before = await scale.textContent()
  await page.keyboard.press('+')
  await expect(scale).not.toHaveText(before!)
})

test('the narrow phone toolbar fits between the header and the overview peek', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/en')
  const controls = page.getByRole('toolbar', { name: 'Map controls' })
  const overview = page.getByRole('dialog', { name: 'Overview' })
  await expect(controls).toHaveAttribute('aria-orientation', 'horizontal')
  await expect(overview).toHaveAttribute('data-anchor', 'bottom')
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect
    .poll(async () => {
      const box = await controls.boundingBox()
      const bar = await page.getByRole('banner').boundingBox()
      const sheet = await overview.boundingBox()
      return (
        box &&
        bar &&
        sheet &&
        box.x >= 0 &&
        box.x + box.width <= 320 &&
        box.y >= bar.y + bar.height &&
        box.y + box.height <= sheet.y
      )
    })
    .toBe(true)
})
