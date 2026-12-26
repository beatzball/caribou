import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// The test server does not count, so these tests put the head's tag in the
// page themselves and answer `/api/visit`. `navigator.webdriver` is hidden:
// the app does not count a browser that a program drives.
async function counting(page: Page, init: { off?: boolean; gpc?: boolean } = {}): Promise<unknown[]> {
  const sent: unknown[] = []
  await page.addInitScript(({ off, gpc }) => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true })
    Object.defineProperty(Navigator.prototype, 'doNotTrack', { get: () => null, configurable: true })
    Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => gpc, configurable: true })
    if (off) localStorage.setItem('caribou.visits', 'off')
  }, { off: init.off ?? false, gpc: init.gpc ?? false })
  await page.route((url) => !url.pathname.includes('.'), async (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback()
    const res = await route.fetch()
    await route.fulfill({ response: res, body: (await res.text()).replace('</head>', '<meta name="caribou-visits" content="on"></head>') })
  })
  await page.route('**/api/visit', (route) => {
    sent.push(route.request().postDataJSON())
    return route.fulfill({ status: 204 })
  })
  return sent
}

const settled = (page: Page) => page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
const note = (page: Page) => page.getByRole('region', { name: 'Visit counts' })

test('each page counts once, as a kind, and never with its address', async ({ page }) => {
  const sent = await counting(page)
  await page.goto('/about', { referer: 'https://bsky.app/' })
  await settled(page)
  await expect.poll(() => sent).toEqual([{ page: 'about', from: 'bluesky' }])
  await page.locator('caribou-nav-rail').getByRole('link', { name: 'Privacy' }).click()
  await expect.poll(() => sent).toEqual([{ page: 'about', from: 'bluesky' }, { page: 'privacy' }])
  await page.goto('/search?q=secret')
  await settled(page)
  await expect.poll(() => sent.length).toBe(3)
  await page.waitForTimeout(500)
  expect(sent[2]).toEqual({ page: 'search' })
  expect(sent).toHaveLength(3)
})

test('the request itself has no address of the page and no cookie', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'caribou.instance', value: 'example.social', url: baseURL! }])
  await counting(page)
  const asked = page.waitForRequest('**/api/visit')
  await page.goto('/search?q=secret')
  const headers = await (await asked).allHeaders()
  expect(headers.referer ?? '').toBe('')
  expect(headers.cookie ?? '').toBe('')
})

test('"Turn off" holds in this tab when storage refuses to keep it', async ({ page }) => {
  const sent = await counting(page)
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } })
  await page.goto('/about')
  await settled(page)
  await expect.poll(() => sent.length).toBe(1)
  await note(page).getByRole('button', { name: 'Turn off' }).click()
  await expect(note(page).getByRole('alert')).toContainText('Turned off until this page loads again')
  await note(page).getByRole('button', { name: 'Close' }).click()
  const rail = page.locator('caribou-nav-rail')
  await rail.getByRole('link', { name: 'Privacy' }).click()
  await expect(page).toHaveURL(/\/privacy$/)
  await page.evaluate(() => { window.dispatchEvent(new StorageEvent('storage', { key: null })) })
  await rail.getByRole('link', { name: 'About' }).click()
  await expect(page).toHaveURL(/\/about$/)
  await page.waitForTimeout(400)
  expect(sent).toHaveLength(1)
  await expect(note(page)).toHaveCount(0)
})

test('the note shows until it is answered, and OK keeps counting', async ({ page }) => {
  const sent = await counting(page)
  await page.goto('/')
  await settled(page)
  await expect(note(page)).toContainText('without cookies. It does not save your IP address')
  expect((await new AxeBuilder({ page }).include('caribou-visit-note').analyze()).violations).toEqual([])
  await note(page).getByRole('button', { name: 'OK' }).click()
  await expect(note(page)).toHaveCount(0)
  await page.reload()
  await settled(page)
  await expect.poll(() => sent.length).toBe(2)
  await expect(note(page)).toHaveCount(0)
})

test('on a phone the note stands above the bottom bar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await counting(page)
  await page.goto('/about')
  await settled(page)
  const box = (await note(page).boundingBox())!
  const home = (await page.locator('caribou-nav-rail').getByRole('link', { name: 'Home' }).boundingBox())!
  expect(box.y + box.height).toBeLessThanOrEqual(home.y)
  await note(page).getByRole('link', { name: 'Privacy' }).click()
  await expect(page).toHaveURL(/\/privacy$/)
})

test('"Turn off" stops the counting, and Settings turns it on again', async ({ page }) => {
  const sent = await counting(page)
  await page.goto('/')
  await settled(page)
  await expect.poll(() => sent.length).toBe(1)
  await note(page).getByRole('button', { name: 'Turn off' }).click()
  await expect(note(page)).toHaveCount(0)
  // Settings needs an account. (The privacy page has the switch for a visitor.)
  await page.route('https://example.social/**', (route) => route.fulfill({ json: [] }))
  await page.evaluate(() => {
    const userKey = 'alice@example.social'
    const session = { userKey, server: 'example.social', token: 'TOKEN', generation: 'G', vapidKey: '', account: null, createdAt: 1 }
    localStorage.setItem('caribou.users', JSON.stringify([[userKey, session]]))
    localStorage.setItem('caribou.activeUserKey', JSON.stringify(userKey))
  })
  await page.goto('/settings')
  await settled(page)
  const box = page.getByRole('checkbox', { name: 'Count my visits on this device' })
  await expect(box).not.toBeChecked()
  await page.waitForTimeout(500)
  expect(sent).toHaveLength(1)
  await box.check()
  await page.goto('/about')
  await expect.poll(() => sent).toEqual([{ page: 'front' }, { page: 'about' }])
})

test('a browser that asks not to be tracked is not counted and sees no note', async ({ page }) => {
  const sent = await counting(page, { gpc: true })
  await page.goto('/about')
  await settled(page)
  await page.waitForTimeout(500)
  expect(sent).toEqual([])
  await expect(note(page)).toHaveCount(0)
})

test('a server that does not count shows no note, asks nothing and says so', async ({ page, request }) => {
  const asked: string[] = []
  page.on('request', (r) => { if (r.url().includes('/api/visit')) asked.push(r.url()) })
  await page.goto('/privacy')
  await settled(page)
  await expect(page.getByText(/It does not count visits/)).toBeVisible()
  await expect(note(page)).toHaveCount(0)
  await page.waitForTimeout(300)
  expect(asked).toEqual([])
  expect((await request.post('/api/visit', { data: { page: 'home' } })).status()).toBe(404)
})
