import { expect, test } from './_fixtures.js'
import { card } from './_moderation.js'
import { THREAD, homeWithPost, staysHome } from './_open-on-tap.js'

// A touch on a post's text opens its thread (#361).

test('a tap on the text opens the thread', async ({ page }) => {
  await homeWithPost(page)
  await card(page, 'p1').locator('.status-content').tap()
  await expect(page).toHaveURL(THREAD)
})

test('a tap that closes the More menu does only that', async ({ page }) => {
  await homeWithPost(page)
  await card(page, 'p1').getByRole('button', { name: 'More actions' }).tap()
  await expect(card(page, 'p1').locator('[data-action="copy-link"]')).toBeVisible()
  const box = (await card(page, 'p1').locator('.status-content').boundingBox())!
  await page.touchscreen.tap(box.x + 5, box.y + 8)
  await expect(card(page, 'p1').locator('[data-action="copy-link"]')).toBeHidden()
  await staysHome(page)
})
