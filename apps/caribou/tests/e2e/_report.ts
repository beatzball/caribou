import { expect, type Page } from './_fixtures.js'
import { API, BOB, json, signIn, status } from './_moderation.js'

export const REMOTE_BOB = { ...BOB, acct: 'bob@other.example', url: 'https://other.example/@bob' }
export { status }

/** Signs in and keeps each report the fake server gets. No other server is asked. */
export async function reports(page: Page): Promise<Record<string, unknown>[]> {
  const got: Record<string, unknown>[] = []
  await signIn(page)
  await page.route(`${API}/v1/reports`, (route) => {
    got.push(route.request().postDataJSON() as Record<string, unknown>)
    return route.fulfill(json({ id: '1', category: 'spam', comment: '', forwarded: false, status_ids: [], rule_ids: [] }))
  })
  return got
}

export const dialog = (page: Page) => page.getByRole('dialog', { name: /^Report/ })

/** Every line and control of the dialog is inside the window. */
export async function expectFits(page: Page) {
  const box = (await dialog(page).boundingBox())!
  const view = page.viewportSize()!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(view.width)
  expect(box.y + box.height).toBeLessThanOrEqual(view.height)
  expect(await dialog(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
}
