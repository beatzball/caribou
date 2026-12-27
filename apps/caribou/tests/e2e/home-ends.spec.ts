import { expect, test, type Page } from './_fixtures.js'
import { NEWEST, USER_KEY, homeFeed, openHome, signInAt } from './_home-feed.js'

const ago = (n: number) => Date.now() - n * 10 * 60_000
const readTo = (behind: number) => ({ id: NEWEST - behind, at: ago(behind) })
const cards = (page: Page) => page.locator('caribou-timeline caribou-status-card')
const size = (page: Page) => page.locator('caribou-feed-size h2')
const detail = (page: Page) => page.locator('caribou-feed-size p')
const end = (page: Page) => page.locator('caribou-feed-end')
const storedId = (page: Page) => page.evaluate((k) =>
  (JSON.parse(localStorage.getItem(`caribou.prefs.${k}`) ?? '{}') as { homePlace?: { place: { id: string } } }).homePlace?.place.id ?? null, USER_KEY)

test('Home says how much is new, ends there, and a reload shows the same', async ({ page }) => {
  const { feed } = await homeFeed(page)
  await signInAt(page, readTo(12))
  await openHome(page)
  await expect(size(page)).toHaveText('12 posts since your last visit')
  await expect(detail(page)).toHaveText('From 7 people, about 1 minute.')
  await expect(cards(page)).toHaveCount(12)
  // The next visit ends at the top of this one, also when the end was not reached.
  await expect.poll(() => storedId(page)).toBe(String(NEWEST))
  await end(page).scrollIntoViewIfNeeded()
  await expect(end(page).getByRole('heading', { name: 'That is all of it.' })).toBeVisible()
  // Nothing older loads by itself.
  expect(feed.requests).toBeLessThanOrEqual(2)
  await page.reload()
  await expect(cards(page)).toHaveCount(12)
  await end(page).getByRole('button', { name: 'Show older posts' }).press('Enter')
  await expect(cards(page).nth(12)).toBeVisible()
  await expect(page.locator('caribou-timeline li').nth(13)).toBeFocused()
})

test('the number goes down while the reader scrolls, no post moves, and a reload keeps it', async ({ page }) => {
  await homeFeed(page)
  await signInAt(page, readTo(18))
  await openHome(page)
  await expect(size(page)).toHaveText('18 posts since your last visit')
  const y = () => cards(page).nth(12).evaluate((el) => el.getBoundingClientRect().top + scrollY)
  const before = await y()
  await page.mouse.move(600, 400)
  await page.mouse.wheel(0, 900)
  const passed = () => cards(page).evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().bottom <= 0).length)
  await expect.poll(passed).toBeGreaterThan(1)
  await page.waitForTimeout(300)
  const n = await passed()
  await expect(size(page)).toHaveText(`${18 - n} of 18 posts left`)
  expect(await y()).toBeCloseTo(before, 1)
  await page.evaluate(() => { history.scrollRestoration = 'manual' })
  await page.reload()
  await expect(size(page)).toHaveText(`${18 - n} of 18 posts left`)
  expect(Number(await cards(page).first().getAttribute('data-status-id'))).toBe(NEWEST)
  await end(page).scrollIntoViewIfNeeded()
  await page.mouse.move(600, 400)
  await page.mouse.wheel(0, 50)
  await expect(size(page)).toHaveText('You have read all 18 posts')
})

test('the number comes in place: no post moves, and no post is asked for twice', async ({ page }) => {
  const { feed } = await homeFeed(page)
  let hold = true
  await page.route('**/api/v1/timelines/home*max_id*', async (route) => {
    await expect.poll(() => hold).toBe(false)
    await route.fallback()
  })
  await signInAt(page, readTo(150))
  await openHome(page)
  await expect(size(page)).toHaveText('At least 20 posts since your last visit')
  const top = () => cards(page).first().evaluate((el) => el.getBoundingClientRect().top)
  const before = await top()
  hold = false
  await expect(size(page)).toHaveText('150 posts since your last visit')
  await expect(detail(page)).toHaveText(/^From 7 people, about \d+ minutes\.$/)
  expect(await top()).toBe(before)
  const requests = feed.requests
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await expect.poll(() => cards(page).count()).toBeGreaterThan(20)
  expect(feed.requests).toBe(requests)
})

test('a long time away: the count stops at 400, and "Start from today" skips the rest', async ({ page }) => {
  const midnight = new Date().setHours(0, 0, 0, 0)
  // Three posts today, whatever the time is; the others before.
  await homeFeed(page, { at: (id) => id > NEWEST - 3 ? Date.now() - (NEWEST - id) : midnight - (NEWEST - id) * 60_000 })
  await signInAt(page, { id: 1, at: midnight - 9e8 })
  await openHome(page)
  await expect(size(page)).toHaveText('At least 400 posts since your last visit')
  await expect(detail(page)).toHaveText('That is a lot to read.')
  // Half an hour later that visit is over, and the number is a real one again.
  const later = await page.context().newPage()
  await homeFeed(later, { newest: NEWEST + 4, at: (id) => midnight - (NEWEST - id) * 60_000 })
  await page.evaluate((k) => {
    const key = `caribou.prefs.${k}`
    const prefs = JSON.parse(localStorage.getItem(key)!) as { homePlace: { at: number } }
    prefs.homePlace.at -= 31 * 60_000
    localStorage.setItem(key, JSON.stringify(prefs))
  }, USER_KEY)
  await openHome(later)
  await expect(size(later)).toHaveText('4 posts since your last visit')
  await later.close()
  await page.getByRole('button', { name: 'Start from today' }).press('Enter')
  await expect(size(page)).toHaveText('3 posts today')
  await expect(cards(page)).toHaveCount(3)
  await expect(end(page)).toBeVisible()
  await expect(page.locator('caribou-timeline li:focus')).toHaveCount(1)
})

test('Back from a post shows the same Home, and new posts wait', async ({ page }) => {
  const { feed } = await homeFeed(page)
  await signInAt(page, readTo(5))
  await openHome(page)
  await expect(cards(page)).toHaveCount(5)
  await end(page).scrollIntoViewIfNeeded()
  await expect.poll(() => storedId(page)).toBe(String(NEWEST))
  await page.locator('caribou-nav-rail').getByRole('link', { name: 'Settings' }).first().click()
  await expect(page).toHaveURL(/settings/)
  feed.newest = NEWEST + 2
  await page.goBack()
  await expect(cards(page)).toHaveCount(5)
  await page.getByRole('button', { name: '2 new posts' }).click()
  await expect(cards(page)).toHaveCount(2)
  await expect(size(page)).toHaveText('2 posts since your last visit')
  await expect(end(page)).toBeVisible()
  // The reader has read them; a reload still shows the same two.
  await expect.poll(() => storedId(page)).toBe(String(NEWEST + 2))
  await page.reload()
  await expect(cards(page)).toHaveCount(2)
})

test('the switch in Settings turns it off', async ({ page }) => {
  const { feed } = await homeFeed(page)
  await signInAt(page, readTo(150))
  await page.goto('/settings')
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  const box = page.getByRole('checkbox', { name: 'Home stops at my last visit' })
  await expect(box).toBeChecked()
  await box.uncheck()
  await openHome(page)
  await expect(cards(page).first()).toBeVisible()
  await expect(size(page)).toHaveCount(0)
  await expect(end(page)).toHaveCount(0)
  await page.waitForTimeout(500)
  // The first page, and no read-ahead (a poll or the scroll sentinel may add one).
  expect(feed.requests).toBeLessThanOrEqual(2)
  expect(await storedId(page)).toBe(String(NEWEST - 150))
})

test('a sign-out removes the place', async ({ page }) => {
  await homeFeed(page)
  await page.route('**/api/signout*', (route) => route.fulfill({ json: {} }))
  await signInAt(page, null)
  await openHome(page)
  await expect(size(page)).toHaveText('From here on, Home has an end')
  expect(await storedId(page)).toBe(String(NEWEST))
  await page.locator('caribou-nav-rail').getByRole('button', { name: /^Accounts/ }).click()
  await page.locator('caribou-nav-rail caribou-menu.account button.signout-btn').click()
  await page.waitForURL((url) => url.pathname === '/')
  await page.waitForLoadState('load')
  await expect.poll(() => page.evaluate((k) => localStorage.getItem(`caribou.prefs.${k}`), USER_KEY)).toBeNull()
})

for (const theme of ['dark', 'light']) {
  test(`the size line and the end fit 320px at the largest text (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await homeFeed(page)
    await signInAt(page, readTo(3), { theme })
    await page.addInitScript(() => localStorage.setItem('caribou.textSize', 'xl'))
    await openHome(page)
    await expect(cards(page)).toHaveCount(3)
    await end(page).scrollIntoViewIfNeeded()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    for (const el of [size(page), end(page).locator('h2'), end(page).locator('caribou-button')]) {
      const box = (await el.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(320)
    }
  })
}
