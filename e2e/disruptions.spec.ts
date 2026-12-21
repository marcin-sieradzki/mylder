import { expect, serveSavedMinute, test } from './recording'

// The Disruptions tab on the SIRI-ET recording's saved minute of 09:22 (docs/screens.md,
// "Disruptions"): its cancellations, read from the snapshot, two 102A buses cancelled and 13 trips
// skipping stops ahead, the A train to Køge St. seven of them, the rest buses.

/** The A train's row, whose seven Danish stop names are the longest line the tab writes. */
const A_SKIPS =
  'Greve St., Karlslunde St., Solrød Strand St., Jersie St., Køge Nord St., Ølby St. og Køge St.'

test('the Disruptions tab lists the cancelled trips, then the trips skipping stops', async ({
  page,
}) => {
  await serveSavedMinute(page)
  await page.goto('/en?tab=disruptions')
  const sheet = page.getByRole('dialog', { name: 'Overview' })
  await expect(sheet.getByRole('tab', { name: /^Disruptions/ })).toHaveText('Disruptions 15')
  const cancelled = sheet.getByRole('list', { name: 'Cancelled trips' }).getByRole('listitem')
  await expect(cancelled).toHaveCount(2)
  await expect(cancelled.first()).toContainText('Herfølge Holmebækskolen')
  await expect(cancelled.first()).toContainText('Was due at Møllebækvej (Tessebøllevej) at 09:22')
  const skipping = sheet.getByRole('list', { name: 'Trips skipping stops' }).getByRole('listitem')
  await expect(skipping).toHaveCount(13)
  await expect(skipping.first()).toContainText("Doesn't stop at Greve St.")
  await expect(sheet.getByText("Rejseplanen's cancellations · updated 09:21")).toBeVisible()
  await expect(sheet.getByText('Show on map')).toHaveCount(0)
})

test('a row opens its trip', async ({ page }) => {
  await serveSavedMinute(page)
  await page.goto('/en?tab=disruptions')
  await page.getByRole('button', { name: 'Bus 102A to Herfølge Holmebækskolen, cancelled' }).click()
  await expect(page).toHaveURL(/[?&]trip=bus\.102A\.4a8f8e09fc\.20261031\.0904(&|$)/)
  await expect(page.getByRole('dialog', { name: /to Herfølge Holmebækskolen/ })).toBeVisible()
})

for (const width of [360, 412]) {
  test(`in Danish on a ${width} px phone, every row fits the sheet`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await serveSavedMinute(page)
    await page.goto('/da?tab=disruptions')
    const sheet = page.getByRole('dialog', { name: 'Overblik' })
    await expect(sheet.getByRole('tab', { name: /^Driftsforstyrrelser/ })).toHaveText(
      'Driftsforstyrrelser 15',
    )
    const row = sheet
      .getByRole('list', { name: 'Ture der springer stop over' })
      .getByRole('listitem')
      .first()
    await row.scrollIntoViewIfNeeded()
    await expect(row).toContainText(`Stopper ikke ved ${A_SKIPS}`)
    // The long list of stops wraps inside the sheet rather than pushing the row past it.
    const [rowBox, sheetBox] = [await row.boundingBox(), await sheet.boundingBox()]
    expect(rowBox!.x + rowBox!.width).toBeLessThanOrEqual(sheetBox!.x + sheetBox!.width + 1)
  })
}
