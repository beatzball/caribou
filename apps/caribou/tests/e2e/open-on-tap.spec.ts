import { expect, test } from './_fixtures.js'
import { card, collectErrors } from './_moderation.js'
import { THREAD, homeWithPost, staysHome } from './_open-on-tap.js'

// A click on a post's text opens its thread (#361).

test('a click on the text opens the thread without a page load', async ({ page }) => {
  const errors = collectErrors(page)
  // The router starts each navigation from a `popstate`, also one to the
  // address the page is at.
  await page.addInitScript(() => {
    const w = window as unknown as { __starts: number }
    w.__starts = 0
    window.addEventListener('popstate', () => { w.__starts++ })
  })
  const starts = () => page.evaluate(() => (window as unknown as { __starts: number }).__starts)
  await homeWithPost(page)
  await page.evaluate(() => { (window as unknown as { __same: boolean }).__same = true })
  await card(page, 'p1').locator('.status-content').click()
  await expect(page).toHaveURL(THREAD)
  await expect(page.locator('caribou-thread caribou-status-card')).toHaveCount(1)
  expect(await page.evaluate(() => (window as unknown as { __same?: boolean }).__same)).toBe(true)
  expect(await starts(), 'the click started one navigation').toBe(1)
  // The post the page is about opens nothing more, not even itself again.
  await page.locator('caribou-thread .status-content').click()
  await page.waitForTimeout(400)
  expect(await starts(), 'no second navigation').toBe(1)
  await expect(page).toHaveURL(THREAD)
  expect(errors).toEqual([])
})

test('the middle button and Ctrl or Cmd open a new tab, and Home stays', async ({ page, context }) => {
  await homeWithPost(page)
  const text = card(page, 'p1').locator('.status-content')
  for (const how of [{ button: 'middle' }, { modifiers: ['ControlOrMeta'] }] as const) {
    const opened = context.waitForEvent('page')
    await text.click(how as Parameters<typeof text.click>[0])
    const tab = await opened
    await expect.poll(() => tab.url()).toMatch(THREAD)
    await tab.close()
  }
  await expect(page).toHaveURL(/\/home$/)
})

test('selecting text does not open the thread, and neither does the click that clears it', async ({ page }) => {
  await homeWithPost(page)
  const text = card(page, 'p1').locator('.status-content p')
  const box = (await text.boundingBox())!
  await page.mouse.move(box.x + 5, box.y + 8)
  await page.mouse.down()
  await page.mouse.move(box.x + 120, box.y + 8, { steps: 5 })
  await page.mouse.up()
  expect(await page.evaluate(() => getSelection()?.toString() ?? '')).not.toBe('')
  await staysHome(page)
  await page.mouse.click(box.x + 60, box.y + box.height - 8)
  await staysHome(page)
  await page.mouse.click(box.x + 60, box.y + box.height - 8)
  await expect(page).toHaveURL(THREAD)
})

test('a click that closes the More menu does only that', async ({ page }) => {
  await homeWithPost(page)
  await card(page, 'p1').getByRole('button', { name: 'More actions' }).click()
  await expect(card(page, 'p1').locator('[data-action="copy-link"]')).toBeVisible()
  const box = (await card(page, 'p1').locator('.status-content').boundingBox())!
  await page.mouse.click(box.x + 5, box.y + 8)
  await expect(card(page, 'p1').locator('[data-action="copy-link"]')).toBeHidden()
  await staysHome(page)
})

test('a middle click that closes the More menu opens no tab, and the next one does', async ({ page, context }) => {
  await homeWithPost(page)
  await card(page, 'p1').getByRole('button', { name: 'More actions' }).click()
  const item = card(page, 'p1').locator('[data-action="copy-link"]')
  await expect(item).toBeVisible()
  const box = (await card(page, 'p1').locator('.status-content').boundingBox())!
  await page.mouse.click(box.x + 5, box.y + 8, { button: 'middle' })
  await staysHome(page)
  // Not every browser closes a menu for the middle button.
  await page.keyboard.press('Escape')
  await expect(item).toBeHidden()
  const opened = context.waitForEvent('page')
  await page.mouse.click(box.x + 5, box.y + 8, { button: 'middle' })
  await opened
})

test('a press on an ALT text that is open, or a long press, does not open the thread', async ({ page }) => {
  await homeWithPost(page, {
    media_attachments: [{
      id: 'm1', type: 'image', url: 'https://example.social/a.png', preview_url: 'https://example.social/a.png',
      remote_url: null, description: 'a red square', blurhash: null, meta: {},
    }],
  })
  const box = (await card(page, 'p1').locator('.status-content').boundingBox())!
  await page.mouse.click(box.x + 60, box.y + 8, { delay: 700 })
  await staysHome(page)
  await card(page, 'p1').locator('button.alt').click()
  const alt = card(page, 'p1').locator('.alt-text')
  await expect(alt).toBeVisible()
  await page.mouse.click(box.x + 5, box.y + 8)
  await expect(alt).toBeHidden()
  await staysHome(page)
})
