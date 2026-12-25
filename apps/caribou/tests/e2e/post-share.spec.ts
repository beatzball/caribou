import { expect, test } from './_fixtures.js'
import { card, collectErrors, signIn } from './_moderation.js'
import { BOB, fakeServer, gotoSettled, status } from './_own-posts.js'

// #358: "Copy link" and "Share" in the post menu, by keyboard.
test('Copy link and Share work from the keyboard and say what happened', async ({ page }) => {
  const errors = collectErrors(page)
  await page.addInitScript(() => {
    const log: string[] = []
    Object.assign(window, { sent: log })
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => { log.push(`copy ${t}`) } } })
    Object.defineProperty(navigator, 'share', { value: async (d: { url: string }) => { log.push(`share ${d.url}`) } })
  })
  await signIn(page)
  await fakeServer(page, [status('2', BOB)])
  await gotoSettled(page, '/home')

  const menu = card(page, '2').getByRole('button', { name: /^More actions/ })
  await menu.focus()
  await page.keyboard.press('Enter')
  await expect(card(page, '2').getByRole('button', { name: 'Copy link' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('caribou-toaster [role="status"]')).toContainText('Link copied')
  await expect(menu).toBeFocused()

  await page.keyboard.press('Enter')
  await card(page, '2').getByRole('button', { name: 'Share…' }).press('Enter')
  const sent = await page.evaluate(() => (window as unknown as { sent: string[] }).sent)
  expect(sent).toHaveLength(2)
  expect(sent[0]).toMatch(/^copy https:\/\//)
  expect(sent[1]).toBe(sent[0]!.replace('copy', 'share'))
  expect(errors).toEqual([])
})
