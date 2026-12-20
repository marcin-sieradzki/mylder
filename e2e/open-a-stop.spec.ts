import { devices, type Locator, type Page } from '@playwright/test'
import {
  API_ONLY,
  API_START,
  CROWDED_START,
  CROWDED_URL,
  expect,
  savedMinute,
  savedStops,
  serveSavedArrivals,
  serveSavedMinute,
  serveSavedStop,
  test,
} from './recording'

// Opening a stop: a tap on its marker opens its departures, the address keeps it through a reload
// and the language switch, its Arrivals tab too, and Esc closes it. The page sees the SIRI-ET
// recording's saved minute of 09:22, and the stop and arrivals answers saved with it where a test
// reads its standing trips; elsewhere the stop route answers from the server's own run.

const stops = savedStops()
/** Tårnby St.: no dot within 1 km of it at 09:22, nor another stop within 300 m. */
const TARNBY = stops.find((stop) => stop.name === 'Tårnby St.')!
/** Where Tårnby St.'s marker is drawn: on its station's track, south of the stop's own point. */
const TARNBY_MARKER = '16.00/55.62986/12.60210'
/** Nørreport St., where four trips stand at 09:22, the S-tog C to Klampenborg first. */
const NORREPORT = stops.find((stop) => stop.id === '6584')!
/** Every vehicle of the saved minute but the cancelled ones, which the map leaves out. */
const DRAWN = String(
  (savedMinute() as { trips: { cancelled?: true }[] }).trips.filter((trip) => !trip.cancelled)
    .length,
)
/** Where Nørreport St.'s marker is drawn, close in: on its S-tog platform. */
const NORREPORT_MARKER = '17.00/55.68345/12.57180'
/** The S-tog C to Klampenborg, standing at Nørreport until 09:23, 1 min late. */
const C_TO_KLAMPENBORG = 's-tog.C.2030045537.20261031.0829'
const C_TRIP = new RegExp(`[?&]trip=${C_TO_KLAMPENBORG.replaceAll('.', '\\.')}(&|$)`)
/** The modes of the trips standing at Nørreport at 09:22, hidden, so none stands. */
const NONE_STANDING = 'hide=bus,s-tog,train'

test('a tap on a stop opens its departures, which the address keeps', async ({ page }) => {
  await serveSavedMinute(page)
  await page.goto(`/en?map=${TARNBY_MARKER}`)
  await expect(page.locator('[data-vehicles]')).toHaveAttribute('data-vehicles', DRAWN)
  const { width, height } = page.viewportSize()!
  // The stops are drawn once the timetable's network has loaded; tap until the marker is there.
  const panel = page.getByRole('dialog', { name: 'Tårnby St.' })
  await expect(async () => {
    await page.mouse.click(width / 2 + 2, height / 2 - 2)
    await expect(panel).toBeVisible({ timeout: 1_000 })
  }).toPass()
  await expect(page).toHaveURL(new RegExp(`[?&]stop=${TARNBY.id}(&|$)`))
  const departures = panel.getByRole('list', { name: 'Departures' })
  await expect(departures.getByRole('listitem').first()).toBeVisible()
  await expect(panel).toContainText("Timetable and Rejseplanen's delays")

  await page.reload()
  await expect(panel.getByRole('list', { name: 'Departures' })).toBeVisible()

  await page
    .getByRole('navigation', { name: 'Language' })
    .getByRole('link', { name: 'Dansk' })
    .click()
  await expect(page).toHaveURL(new RegExp(`^[^?]*/da\\?.*stop=${TARNBY.id}`))
  await expect(panel.getByRole('list', { name: 'Afgange' })).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await expect(page).not.toHaveURL(/stop=/)
})

test('a stop’s panel lists the trips standing at its platforms, and opens one’s vehicle', async ({
  page,
}) => {
  // Nørreport St. at 09:22, where the S-tog C to Klampenborg stands until it leaves at 09:23.
  await serveSavedMinute(page)
  await serveSavedStop(page, NORREPORT.id)
  await page.goto(`/en?stop=${NORREPORT.id}`)
  const panel = page.getByRole('dialog', { name: 'Nørreport St.' })
  const standing = panel.getByRole('region', { name: 'At the platforms now' })
  await expect(standing.getByRole('listitem')).toHaveCount(4)
  const train = standing.getByRole('listitem').filter({ hasText: 'Klampenborg St.' })
  await expect(train).toContainText('C')
  await expect(train).toContainText('Estimated')
  await expect(train).toContainText('09:23')
  await expect(train).toContainText(/\d+ min|Now/)
  await train.getByRole('button', { name: 'S-tog C to Klampenborg St.' }).click()
  await expect(page.getByRole('dialog', { name: /C to Klampenborg St\./ })).toBeVisible()
  await expect(page).toHaveURL(C_TRIP)
})

const { defaultBrowserType: _, ...PIXEL_7 } = devices['Pixel 7']

/** Perron's size.sheet-peek, as the page's token stylesheet gives it, in CSS pixels. */
const leastPeekOf = (page: Page) =>
  page.evaluate(() =>
    Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--perron-size-sheet-peek'),
    ),
  )

/**
 * A phone's stop sheet at its peek: its tablist whole on the screen, at the sheet's foot, the
 * peek rising as far as the tabs need and no further, or to size.sheet-peek where that is more;
 * and the map's corner credit whole above the sheet. Nothing here clicks or scrolls:
 * toBeInViewport reads where the tablist is, as the rider sees it.
 */
async function expectTabsAtPeek(page: Page, panel: Locator) {
  const tabs = panel.getByRole('tablist', { name: 'Departures and arrivals' })
  await expect(tabs).toBeInViewport({ ratio: 1 })
  const { height } = page.viewportSize()!
  const least = await leastPeekOf(page)
  const credit = page.locator('small', { hasText: 'Transit data' })
  await expect(credit).toBeInViewport({ ratio: 1 })
  await expect(async () => {
    const box = (await tabs.boundingBox())!
    const sheet = (await panel.boundingBox())!
    // The peek is the larger of where the tabs end, from the sheet's top, and size.sheet-peek:
    // it ends at the tabs' foot, or, where they end higher, at the usual peek with room below.
    const peek = height - sheet.y
    const tabsEnd = box.y + box.height - sheet.y
    expect(Math.abs(peek - Math.max(tabsEnd, least))).toBeLessThan(1)
    // The credit stands on the sheet's peek, none of it under the sheet.
    const words = (await credit.boundingBox())!
    expect(words.y + words.height).toBeLessThanOrEqual(sheet.y)
  }).toPass()
}

/**
 * A phone's stop sheet opens at its peek with its tabs on the screen, whether trips stand there or
 * not, so the rider knows the departures are there before any drag or scroll.
 */
function peekTests() {
  test('a stop with trips standing shows its tabs under the standing row', async ({ page }) => {
    // Nørreport St. at 09:22, where four trips stand, the S-tog C to Klampenborg first.
    await serveSavedMinute(page)
    await serveSavedStop(page, NORREPORT.id)
    await page.goto(`/en?stop=${NORREPORT.id}`)
    const panel = page.getByRole('dialog', { name: 'Nørreport St.' })
    await expect(
      panel.getByRole('list', { name: 'At the platforms now' }).getByRole('listitem').first(),
    ).toContainText('Klampenborg St.')
    await expectTabsAtPeek(page, panel)
  })

  test('a stop with nothing standing shows its tabs too', async ({ page }) => {
    // Fændediget at 09:22, where nothing stands, its five lines' badges filling the header.
    await serveSavedMinute(page)
    await serveSavedStop(page, '5344')
    await page.goto('/en?stop=5344')
    const panel = page.getByRole('dialog', { name: 'Fændediget' })
    await expect(panel.getByRole('region', { name: 'At the platforms now' })).toContainText(
      'No vehicle of the types shown is standing at the platforms now.',
    )
    await expectTabsAtPeek(page, panel)
  })

  test(
    'a stop with six trains standing shows its tabs under their row',
    API_ONLY,
    async ({ page }) => {
      // API only: København H on the crowded recording of Rejseplanen's answers, where six trains
      // stand from 07:20 to 07:24; no saved SIRI-ET minute stands more than four at a stop.
      await page.clock.setSystemTime(API_START)
      await page.goto(`${CROWDED_URL}/en?stop=8600626`)
      const panel = page.getByRole('dialog', { name: 'København H' })
      await expect(
        panel.getByRole('list', { name: 'At the platforms now' }).getByRole('listitem'),
      ).toHaveCount(6)
      await expectTabsAtPeek(page, panel)
    },
  )
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  peekTests()

  test('a stop’s sheet holds still under the finger while a trip comes to stand, then peeks to its tabs', async ({
    page,
  }) => {
    // Nørreport St. at 09:22 with the buses, S-tog and trains hidden, so nothing stands until the
    // S-tog filter shows the C to Klampenborg.
    await serveSavedMinute(page)
    await serveSavedStop(page, NORREPORT.id)
    await page.goto(`/en?stop=${NORREPORT.id}&${NONE_STANDING}`)
    const panel = page.getByRole('dialog', { name: 'Nørreport St.' })
    await expect(panel.getByRole('region', { name: 'At the platforms now' })).toContainText(
      'No vehicle of the types shown is standing at the platforms now.',
    )
    await expectTabsAtPeek(page, panel)
    // The rider drags the sheet's header up a little and holds it there.
    const title = (await panel.getByRole('heading', { name: 'Nørreport St.' }).boundingBox())!
    await page.mouse.move(title.x + 4, title.y + 4)
    await page.mouse.down()
    await page.mouse.move(title.x + 4, title.y - 16, { steps: 8 })
    await expect(panel).toHaveAttribute('data-swiping')
    const held = (await panel.boundingBox())!.y
    // The C comes in while the finger is down, by the filter, as the next minute's answer could.
    await page
      .getByRole('group', { name: 'Filters' })
      .getByRole('button', { name: /^S-tog/ })
      .evaluate((button: HTMLButtonElement) => button.click())
    await expect(panel.getByRole('list', { name: 'At the platforms now' })).toBeVisible()
    // Thirty frames, room for a new peek to move the sheet, were it measured during the drag.
    await page.evaluate(
      () =>
        new Promise<void>((done) => {
          const frame = (left: number) =>
            left === 0 ? done() : requestAnimationFrame(() => frame(left - 1))
          frame(30)
        }),
    )
    expect(Math.abs((await panel.boundingBox())!.y - held)).toBeLessThan(1)
    // Let go: the sheet settles at its new peek, down to its tabs under the C.
    await page.mouse.up()
    await expectTabsAtPeek(page, panel)
  })

  test('a stop not found after one with a trip standing peeks as little as any', async ({
    page,
  }) => {
    // Nørreport St. at 09:22, where four trips stand, their row lifting the tabs and the peek with
    // them.
    await serveSavedMinute(page)
    await serveSavedStop(page, NORREPORT.id)
    await page.goto(`/en?stop=${NORREPORT.id}`)
    const found = page.getByRole('dialog', { name: 'Nørreport St.' })
    await expect(found.getByRole('list', { name: 'At the platforms now' })).toBeVisible()
    await expectTabsAtPeek(page, found)
    const { height } = page.viewportSize()!
    const least = await leastPeekOf(page)
    const lifted = (await found.boundingBox())!
    expect(height - lifted.y).toBeGreaterThan(least + 1)
    const credit = page.locator('small', { hasText: 'Transit data' })
    const words = (await credit.boundingBox())!
    const clear = lifted.y - words.y - words.height
    // While the rider holds the sheet up a little, so the next stop's loading measures no peek of
    // its own first, a step forward in the page's own history opens, in the same sheet, a stop
    // that isn't there: it has no tabs to peek down to.
    await page.evaluate(() => history.pushState(null, '', '/en?stop=nowhere'))
    await page.goBack()
    const title = (await found.getByRole('heading', { name: 'Nørreport St.' }).boundingBox())!
    await page.mouse.move(title.x + 4, title.y + 4)
    await page.mouse.down()
    await page.mouse.move(title.x + 4, title.y - 16, { steps: 8 })
    await expect(found).toHaveAttribute('data-swiping')
    await page.goForward()
    const lost = page.getByRole('dialog', { name: 'Stop not found' })
    await expect(lost).toBeVisible()
    // Let go: the sheet peeks as little as any, and the credit follows it down.
    await page.mouse.up()
    await expect(async () => {
      const sheet = (await lost.boundingBox())!
      expect(Math.abs(height - sheet.y - least)).toBeLessThan(1)
      const below = (await credit.boundingBox())!
      expect(Math.abs(sheet.y - below.y - below.height - clear)).toBeLessThan(1)
    }).toPass()
  })

  test.describe('on a Pixel 7', () => {
    test.use(PIXEL_7)
    peekTests()
  })

  test('a link to a stop opens its sheet in front of the Overview’s, its tabs in reach', async ({
    page,
  }) => {
    // Nørreport St., with its saved departures and arrivals. The Overview stays open at its peek.
    await serveSavedMinute(page)
    await serveSavedStop(page, NORREPORT.id)
    await serveSavedArrivals(page, NORREPORT.id)
    await page.goto(`/en?stop=${NORREPORT.id}`)
    await expect(page.getByRole('dialog', { name: 'Overview' })).toBeVisible()
    const panel = page.getByRole('dialog', { name: 'Nørreport St.' })
    await expect(panel).toHaveAttribute('data-anchor', 'bottom')
    // A tap lands on the tab only when no other sheet lies over it.
    await panel.getByRole('tab', { name: 'Arrivals' }).click()
    await expect(page).toHaveURL(new RegExp(`[?&]stop=${NORREPORT.id}&board=arrivals(&|$)`))
    await expect(panel.getByRole('list', { name: 'Arrivals' })).toBeVisible()
  })

  test('a link to a stop’s arrivals opens in front of the Overview, its rows in reach', async ({
    page,
  }) => {
    // Nørreport St. at 09:22, where the S-tog C to Klampenborg stands until it leaves at 09:23.
    await serveSavedMinute(page)
    await serveSavedStop(page, NORREPORT.id)
    await serveSavedArrivals(page, NORREPORT.id)
    await page.goto(`/en?stop=${NORREPORT.id}&board=arrivals`)
    await expect(page.getByRole('dialog', { name: 'Overview' })).toBeVisible()
    const panel = page.getByRole('dialog', { name: 'Nørreport St.' })
    await expect(panel.getByRole('tab', { name: 'Arrivals' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await panel
      .getByRole('region', { name: 'At the platforms now' })
      .getByRole('button', { name: 'S-tog C to Klampenborg St.' })
      .click()
    await expect(page.getByRole('dialog', { name: /C to Klampenborg St\./ })).toBeVisible()
    await expect(page).toHaveURL(C_TRIP)
  })

  test('a stop’s standing trips are a row that scrolls sideways above the tabs, each opening its vehicle', async ({
    page,
  }) => {
    // Nørreport St. at 09:22, where the S-tog C to Klampenborg stands until it leaves at 09:23.
    // Dots sit on the stop's marker, and a tap on a dot opens the vehicle, so every mode is hidden
    // for the tap on the stop, and the S-tog shown again once its panel is open. The Overview
    // stays open at its peek, and the stop's sheet opens in front of it.
    await serveSavedMinute(page)
    await serveSavedStop(page, NORREPORT.id)
    await page.goto(`/en?hide=bus,metro,s-tog,train,light-rail&map=${NORREPORT_MARKER}`)
    await expect(page.getByRole('dialog', { name: 'Overview' })).toBeVisible()
    const { width, height } = page.viewportSize()!
    const panel = page.getByRole('dialog', { name: 'Nørreport St.' })
    await expect(async () => {
      await page.mouse.click(width / 2, height / 2)
      await expect(panel).toBeVisible({ timeout: 1_000 })
    }).toPass()
    await expect(panel).toHaveAttribute('data-anchor', 'bottom')
    const standing = panel.getByRole('region', { name: 'At the platforms now' })
    await expect(standing).toContainText(
      'No vehicle of the types shown is standing at the platforms now.',
    )

    await page
      .getByRole('group', { name: 'Filters' })
      .getByRole('button', { name: /^S-tog/ })
      .click()
    const row = standing.getByRole('list', { name: 'At the platforms now' })
    await expect(row).toHaveCSS('overflow-x', 'auto')
    const bus = row.getByRole('listitem').filter({ hasText: 'Klampenborg St.' })
    await expect(bus).toContainText('C')
    await expect(bus).toContainText('Estimated')
    await expect(bus).toContainText('09:23')
    await expect(bus).toContainText(/\d+ min|Now/)
    // One card, narrower than the row, so the next one would sit beside it; the row above the tabs.
    const card = (await bus.boundingBox())!
    const across = (await row.boundingBox())!
    expect(card.width).toBeLessThan(across.width)
    // Padded by space.200, as a row is, rather than by the raised Surface's space.300.
    await expect(bus).toHaveCSS('padding-block-start', '8px')
    await expect(bus).toHaveCSS('padding-inline-start', '8px')
    const tabs = (await panel
      .getByRole('tablist', { name: 'Departures and arrivals' })
      .boundingBox())!
    expect(card.y + card.height).toBeLessThanOrEqual(tabs.y)

    await bus.getByRole('button', { name: 'S-tog C to Klampenborg St.' }).click()
    await expect(page.getByRole('dialog', { name: /C to Klampenborg St\./ })).toBeVisible()
    await expect(page).toHaveURL(C_TRIP)
  })
})

test('a stop’s panel switches to its arrivals, which the address keeps', async ({ page }) => {
  // Nørreport St., where buses, S-tog and trains arrive. Its departures and arrivals are the saved
  // answers of 09:22, the same whenever the test runs.
  await serveSavedMinute(page)
  await serveSavedStop(page, NORREPORT.id)
  await serveSavedArrivals(page, NORREPORT.id)
  await page.goto(`/en?stop=${NORREPORT.id}`)
  const panel = page.getByRole('dialog', { name: 'Nørreport St.' })
  const tabs = panel.getByRole('tablist', { name: 'Departures and arrivals' })
  await expect(tabs.getByRole('tab', { name: 'Departures' })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(panel.getByRole('list', { name: 'Departures' })).toBeVisible()
  await tabs.getByRole('tab', { name: 'Arrivals' }).click()
  await expect(page).toHaveURL(new RegExp(`[?&]stop=${NORREPORT.id}&board=arrivals(&|$)`))
  const arrivals = panel.getByRole('tabpanel', { name: 'Arrivals' })
  const first = arrivals.getByRole('list', { name: 'Arrivals' }).getByRole('listitem').first()
  await expect(first).toContainText(/From \S/)
  await expect(first).toContainText(/\d+ min|Now/)
  await expect(arrivals).toContainText("Timetable and Rejseplanen's delays")

  await page.reload()
  await expect(panel.getByRole('tab', { name: 'Arrivals' })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(panel.getByRole('list', { name: 'Arrivals' })).toBeVisible()

  await panel.getByRole('tab', { name: 'Departures' }).click()
  await expect(page).not.toHaveURL(/board=/)
  await expect(panel.getByRole('list', { name: 'Departures' })).toBeVisible()
})

test('the pointer turns over a stop’s marker, as over a dot', async ({ page }) => {
  await serveSavedMinute(page)
  await page.goto(`/en?map=${TARNBY_MARKER}`)
  await expect(page.locator('[data-vehicles]')).toHaveAttribute('data-vehicles', DRAWN)
  const { width, height } = page.viewportSize()!
  const marker = { x: width / 2, y: height / 2 }
  const canvas = page.locator('.maplibregl-canvas')
  await expect(async () => {
    await page.mouse.move(marker.x + 40, marker.y + 40)
    await page.mouse.move(marker.x + 2, marker.y - 2)
    await expect(canvas).toHaveCSS('cursor', 'pointer', { timeout: 500 })
  }).toPass()
  await page.mouse.move(marker.x + 60, marker.y + 60)
  await expect(canvas).not.toHaveCSS('cursor', 'pointer')
})

test('a stop’s panel leaves the map’s controls and credit in view on a wide screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`/en?stop=${TARNBY.id}`)
  const panel = page.getByRole('dialog', { name: 'Tårnby St.' })
  await expect(panel.getByRole('list', { name: 'Departures' })).toBeVisible()
  // Once the panel has slid in.
  await expect(async () => {
    const side = (await panel.boundingBox())!
    expect(side.x + side.width).toBeGreaterThan(1250)
    for (const part of [
      page.getByRole('toolbar', { name: 'Map controls' }),
      page.getByRole('link', { name: 'Rejseplanen' }),
    ]) {
      const box = (await part.boundingBox())!
      expect(box.x + box.width).toBeLessThanOrEqual(side.x)
    }
  }).toPass()
})

test('an unknown stop in the address opens as not found', async ({ page }) => {
  await page.goto('/en?stop=nowhere')
  await expect(page.getByRole('dialog', { name: 'Stop not found' })).toBeVisible()
})

test(
  'a stop where more than four trains stand lists four, and the rest on Show all',
  API_ONLY,
  async ({ page }) => {
    // API only: København H on the crowded recording of Rejseplanen's answers, where six trains
    // stand from 07:20 to 07:24 by its server's clock, which this test's first request starts; no
    // saved SIRI-ET minute stands more than four at a stop.
    expect(CROWDED_START).toBe(API_START)
    await page.clock.setSystemTime(API_START)
    await page.goto(`${CROWDED_URL}/en?stop=8600626`)
    const panel = page.getByRole('dialog', { name: 'København H' })
    const standing = panel.getByRole('region', { name: 'At the platforms now' })
    const trains = standing.getByRole('listitem')
    await expect(trains).toHaveCount(4)
    await expect(trains.first()).toContainText('Næstved St.')
    await expect(standing).not.toContainText('Holte St.')
    await standing.getByRole('button', { name: 'Show all 6' }).click()
    await expect(trains).toHaveCount(6)
    await expect(trains.nth(4)).toContainText('Holte St.')
    await expect(trains.nth(5)).toContainText('Hillerød St.')
    await expect(standing.getByRole('button', { name: 'Show fewer' })).toBeVisible()
  },
)
