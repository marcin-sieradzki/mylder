import type { Page } from '@playwright/test'
import { expect, savedMinute, serveSavedMinute, test } from './recording'

// Following a vehicle: tap a Metro train's dot, press Follow, and the camera keeps the train
// under the map's centre as it runs on, through a zoom; a pan ends it. Show whole line raises the
// highlight chip, which clears it. On a tilted, turned map, opened from a link with the train's
// panel open, Follow and Show whole line keep the tilt and heading. The page sees the SIRI-ET
// recording's saved minute of 09:22.

interface Trip {
  key: string
  position: [number, number]
  cancelled?: true
}
const minute = savedMinute() as { trips: Trip[] }
/** Every vehicle of the minute but the cancelled ones, which the map leaves out. */
const DRAWN = String(minute.trips.filter((trip) => !trip.cancelled).length)
/** An M2 train to the airport, running on Amager, with no other dot within 500 m. */
const M2 = minute.trips.find((trip) => trip.key === 'metro.M2.2da712d7e5.20261031.0900')!
const [LAT, LON] = M2.position.map((degrees) => degrees.toFixed(5))

/** Opens the M2 train's detail with a tap on its dot. */
async function openTheTrain(page: Page) {
  await serveSavedMinute(page)
  await page.goto(`/en?map=14.00/${LAT}/${LON}`)
  await expect(page.locator('[data-vehicles]')).toHaveAttribute('data-vehicles', DRAWN)
  const { width, height } = page.viewportSize()!
  const panel = page.getByRole('dialog', { name: /to Københavns Lufthavn St\. \(Metro\)/ })
  await expect(async () => {
    await page.mouse.click(width / 2 + 4, height / 2 - 4)
    await expect(panel).toBeVisible({ timeout: 1_000 })
  }).toPass()
  return panel
}

/** The card of the dot under the map's centre, after the pointer comes to rest there. */
async function cardAtCentre(page: Page, nudge: number) {
  const { width, height } = page.viewportSize()!
  await page.mouse.move(width / 2 + nudge, height / 2)
  return page.getByRole('tooltip')
}

test('Follow keeps a Metro train under the centre until the viewer pans', async ({ page }) => {
  // It watches the train for seconds of the page's own clock, while the map draws every frame.
  test.slow()
  const panel = await openTheTrain(page)
  const follow = panel.getByRole('button', { name: 'Follow' })
  await follow.click()
  await expect(follow).toHaveAttribute('aria-pressed', 'true')
  // Closer in, the train runs off a fixed point within a few seconds: 12 m/s is 5 px a second.
  const zoomIn = page.getByRole('button', { name: 'Zoom in' })
  for (let i = 0; i < 3; i++) await zoomIn.click()
  await expect(follow).toHaveAttribute('aria-pressed', 'true')

  for (const [i, wait] of [0, 4_000, 4_000].entries()) {
    await page.waitForTimeout(wait)
    const card = await cardAtCentre(page, i % 2 === 0 ? 1 : -1)
    await expect(card).toContainText('M2 to Københavns Lufthavn St. (Metro)')
  }

  // A drag across the map is a pan: Follow ends, and the address keeps where the map was left,
  // which stays put while the train runs on.
  const { width, height } = page.viewportSize()!
  await page.mouse.move(width / 2 - 100, height / 2 + 150)
  await page.mouse.down()
  for (let step = 1; step <= 10; step++) {
    await page.mouse.move(width / 2 - 100 + step * 20, height / 2 + 150)
    await page.waitForTimeout(30)
  }
  await page.mouse.up()
  await expect(follow).toHaveAttribute('aria-pressed', 'false')
  await expect(page).toHaveURL(/[?&]map=/)
  const left = new URL(page.url()).searchParams.get('map')
  await page.waitForTimeout(3_000)
  expect(new URL(page.url()).searchParams.get('map')).toBe(left)
  const card = await cardAtCentre(page, 1)
  await expect(card).toBeHidden()
})

test("Show whole line raises the chip, and the chip clears the train's line", async ({ page }) => {
  const panel = await openTheTrain(page)
  await panel.getByRole('button', { name: 'Show whole line' }).click()
  const chip = page.getByRole('button', { name: 'Showing: line M2 · Clear' })
  await expect(chip).toHaveAttribute('aria-pressed', 'true')
  // The highlight stays when the panel closes, and Esc then clears it.
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await expect(chip).toBeVisible()
  await chip.click()
  await expect(chip).toBeHidden()
})

/** Opens the M2 train's detail from a link to it on a map tilted 50° and turned 30° anticlockwise. */
async function openTheTrainTilted(page: Page) {
  await serveSavedMinute(page)
  await page.goto(`/en?map=14.00/${LAT}/${LON}/-30.0/50.0&trip=${M2.key}`)
  const map = page.locator('[data-vehicles]')
  await expect(map).toHaveAttribute('data-vehicles', DRAWN)
  await expect(map).toHaveAttribute('data-tilt', '50')
  await expect(map).toHaveAttribute('data-heading', '-30')
  const panel = page.getByRole('dialog', { name: /to Københavns Lufthavn St\. \(Metro\)/ })
  await expect(panel).toBeVisible()
  return { map, panel }
}

test('Follow on a tilted, turned map keeps the tilt and heading with the train under the centre', async ({
  page,
}) => {
  test.slow()
  const { map, panel } = await openTheTrainTilted(page)
  const follow = panel.getByRole('button', { name: 'Follow' })
  await follow.click()
  await expect(follow).toHaveAttribute('aria-pressed', 'true')
  for (const [i, wait] of [0, 4_000].entries()) {
    await page.waitForTimeout(wait)
    const card = await cardAtCentre(page, i % 2 === 0 ? 1 : -1)
    await expect(card).toContainText('M2 to Københavns Lufthavn St. (Metro)')
  }
  await expect(follow).toHaveAttribute('aria-pressed', 'true')
  await expect(map).toHaveAttribute('data-tilt', '50')
  await expect(map).toHaveAttribute('data-heading', '-30')
})

test('Show whole line on a tilted, turned map fits the line and keeps the tilt and heading', async ({
  page,
}) => {
  const { map, panel } = await openTheTrainTilted(page)
  await panel.getByRole('button', { name: 'Show whole line' }).click()
  await expect(page.getByRole('button', { name: 'Showing: line M2 · Clear' })).toBeVisible()
  // Once the camera has come to rest further out, on the whole line, the address keeps the angle.
  await expect(page).toHaveURL(/[?&]map=1[0-3]\.\d\d\/[\d.]+\/[\d.]+\/-30\.0\/50\.0(&|$)/)
  await expect(map).toHaveAttribute('data-tilt', '50')
  await expect(map).toHaveAttribute('data-heading', '-30')
})
