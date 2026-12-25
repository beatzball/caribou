import { expect, type Page } from './_fixtures.js'
import { API, BOB, homeWith, json, signIn, status } from './_moderation.js'

export const THREAD = /\/@bob@example\.social\/p1$/

/** Home with one long post, `p1`, whose thread the fake server has. */
export async function homeWithPost(page: Page, over: Record<string, unknown> = {}) {
  const post = { ...status('p1', BOB), content: `<p>${'plain words to read '.repeat(12)}</p>`, ...over }
  await signIn(page)
  await page.route(`${API}/v1/statuses/p1{,/context}`, (route) => route.fulfill(json(
    route.request().url().includes('/context') ? { ancestors: [], descendants: [] } : post)))
  await homeWith(page, [post])
}

/** The page stays on Home, with no thread, after a time in which a thread would open. */
export async function staysHome(page: Page) {
  await page.waitForTimeout(400)
  await expect(page).toHaveURL(/\/home$/)
  expect(page.context().pages()).toHaveLength(1)
}
