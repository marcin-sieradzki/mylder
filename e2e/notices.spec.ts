import { expect, test } from './recording'

// The page notices over the map: the browser's own Disconnected. The time rules are the screen
// tests'.

test('a page whose polls fail says so at once, and the Updated line keeps its time', async ({
  page,
}) => {
  await page.goto('/en')
  const updated = page.getByRole('banner').getByText(/^Updated \d\d:\d\d:\d\d$/)
  await expect(updated).toBeVisible()
  const before = await updated.textContent()

  await page.route('**/api/snapshot', (route) => route.abort('internetdisconnected'))
  // On to the next poll, a minute and a jitter on.
  await page.clock.fastForward('01:10')
  const notice = page.getByRole('status').filter({ hasText: 'No connection since' })
  await expect(notice).toHaveText(
    /^No connection since \d\d:\d\d\. Vehicles move on the last data from \d\d:\d\d:\d\d\.$/,
  )
  await expect(updated).toHaveText(before!)
})
