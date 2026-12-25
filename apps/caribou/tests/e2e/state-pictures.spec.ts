import { expect, test, type Page } from './_fixtures.js'

const INSTANCE = 'example.social'
const PICTURE_CODE = /\/_litro\/assets\/caribou-picture-[\w-]+\.js$/
const json = (body: unknown) => ({
  status: 200, contentType: 'application/json', body: JSON.stringify(body),
  headers: { 'access-control-allow-origin': '*' },
})

async function signIn(page: Page) {
  await page.addInitScript(() => {
    const key = 'alice@example.social'
    localStorage.setItem('caribou.users', JSON.stringify([[key, {
      userKey: key, server: 'example.social', token: 'TOKEN', vapidKey: '',
      account: { id: 'a1', username: 'alice', acct: 'alice' }, createdAt: 1,
    }]]))
    localStorage.setItem('caribou.activeUserKey', JSON.stringify(key))
  })
  await page.route(`https://${INSTANCE}/**`, (route) => route.fulfill(json([])))
}
const settled = (page: Page) => page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
const livePage = (page: Page) => page.locator('litro-outlet > :not([hidden])')

test('page not found has its picture in the server HTML', async ({ page, request }) => {
  const body = await (await request.get('/no-such-page')).text()
  expect(body).toMatch(/<caribou-picture[^>]* aria-hidden="true"[^>]*>.*<svg viewBox="0 0 600 300">/s)
  await page.goto('/no-such-page')
  await settled(page)
  await expect(livePage(page).locator('caribou-picture svg').first()).toBeVisible()
  await expect(livePage(page).locator('caribou-picture > svg, caribou-picture svg[viewBox="0 0 600 300"]')).toHaveCount(1)
})

test('an empty Home says so and leads to Search; the picture is not in the reading order', async ({ page }) => {
  await signIn(page)
  await page.goto('/home')
  await settled(page)
  const home = livePage(page).locator('caribou-timeline')
  await expect(home.getByRole('heading', { name: 'Home is empty' })).toBeVisible()
  await expect(home.locator('caribou-picture svg').first()).toBeVisible()
  await expect(home.getByRole('img')).toHaveCount(0)
  await home.getByRole('link', { name: 'Find people' }).click()
  await expect(page).toHaveURL(/\/search$/)
})

test('the place of the picture is there before the picture, and stays when it cannot load', async ({ page }) => {
  await signIn(page)
  let fail!: () => void
  const held = new Promise<void>((r) => { fail = r })
  let asked = 0
  await page.route(PICTURE_CODE, async (route) => {
    asked++
    await held
    await route.fulfill({ status: 404, body: 'not found' })
  })
  // The page's own sign of a failed import. Not a response event: Firefox
  // has none for a module that a route answers with a 404.
  await page.addInitScript(() => {
    addEventListener('vite:preloadError', () => { document.documentElement.dataset.importFailed = '' })
  })
  let documents = 0
  page.on('response', (r) => { if (new URL(r.url()).pathname === '/notifications') documents++ })
  await page.goto('/notifications')
  await settled(page)
  const text = livePage(page).getByText('No notifications yet.')
  await expect(text).toBeVisible()
  await expect.poll(() => asked).toBe(1)
  const before = await text.boundingBox()
  expect((await livePage(page).locator('caribou-picture').boundingBox())!.height).toBeGreaterThan(100)

  fail()
  await expect(page.locator('html')).toHaveAttribute('data-import-failed')
  // Any reload would start from the failed import, in the same task queue.
  await page.evaluate(() => new Promise((r) => setTimeout(r, 300)))
  expect(await text.boundingBox()).toEqual(before)
  // The page was not loaded again for a picture.
  expect(documents).toBe(1)
})

test('a page with no empty state does not load the pictures', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (r) => { if (PICTURE_CODE.test(r.url())) asked.push(r.url()) })
  await page.goto('/about')
  await settled(page)
  await page.waitForLoadState('networkidle')
  expect(asked).toEqual([])
})
