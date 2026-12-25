import { expect, test, type Page } from './_fixtures.js'
import { NEWEST, homeFeed, openHome, signInAt } from './_home-feed.js'

// "Oldest first" on Home (README, "Home ends", point 7), on invented posts.
const readTo = (behind: number) => ({ id: NEWEST - behind, at: Date.now() - behind * 600_000 })
const cards = (page: Page) => page.locator('caribou-timeline caribou-status-card')
const ids = (page: Page) => cards(page).evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.statusId)))
const end = (page: Page) => page.locator('caribou-feed-end')
const choice = (page: Page) => page.getByRole('button', { name: 'Oldest first' })
const upTo = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i)

test('it is off, one press turns the list, and the account remembers it', async ({ page }) => {
  await homeFeed(page)
  await signInAt(page, readTo(12))
  await openHome(page)
  await expect(choice(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(cards(page)).toHaveCount(12)
  expect((await ids(page))[0]).toBe(NEWEST)
  await choice(page).press('Enter')
  await expect(choice(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(choice(page)).toBeFocused()
  expect(await ids(page)).toEqual(upTo(NEWEST - 11, 12))
  // Read on a little, and come back: Home starts at the first post not passed.
  await page.mouse.move(600, 400)
  await page.mouse.wheel(0, 900)
  const passed = () => cards(page).evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().bottom <= 0).length)
  await expect.poll(passed).toBeGreaterThan(1)
  await page.waitForTimeout(300)
  const n = await passed()
  await page.evaluate(() => { history.scrollRestoration = 'manual' })
  await page.reload()
  await expect(cards(page)).toHaveCount(12 - n)
  expect(await ids(page)).toEqual(upTo(NEWEST - 11 + n, 12 - n))
})

test('a long list grows at the bottom, nothing above moves, and the end comes last', async ({ page }) => {
  await homeFeed(page)
  await signInAt(page, readTo(100), { homeOldest: true })
  await openHome(page)
  await expect(cards(page)).toHaveCount(40)
  expect(await ids(page)).toEqual(upTo(NEWEST - 99, 40))
  await expect(end(page)).toHaveCount(0)
  const top = await cards(page).nth(5).evaluate((e) => e.getBoundingClientRect().top + scrollY)
  for (let i = 0; i < 12 && await end(page).count() === 0; i++) {
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
    await page.waitForTimeout(150)
  }
  await expect(end(page)).toHaveCount(1)
  expect(await ids(page)).toEqual(upTo(NEWEST - 99, 100))
  expect(await cards(page).nth(5).evaluate((e) => e.getBoundingClientRect().top + scrollY)).toBeCloseTo(top, 1)
  await end(page).getByRole('button', { name: 'Show older posts' }).click()
  await expect.poll(async () => (await ids(page))[100]).toBe(NEWEST - 100)
})

test('the list waits for the end, and never turns while someone reads', async ({ page }) => {
  await homeFeed(page)
  let release = () => {}
  const held = new Promise<void>((r) => { release = r })
  await page.route('**/api/v1/timelines/home*max_id*', async (route) => { await held; await route.fallback() })
  await signInAt(page, readTo(50), { homeOldest: true })
  await openHome(page)
  await expect(page.getByText('Finding where you left off…')).toBeVisible()
  await expect(cards(page)).toHaveCount(0)
  release()
  await expect(cards(page).first()).toHaveAttribute('data-status-id', String(NEWEST - 49))
})

test('more than 400 posts: the newest are first, and Home says so', async ({ page }) => {
  await homeFeed(page)
  await signInAt(page, { id: 1, at: Date.now() - 9e9 }, { homeOldest: true })
  await openHome(page)
  await expect(page.locator('caribou-feed-size p')).toHaveText('That is a lot to read, so the newest are first.')
  await expect(cards(page).first()).toHaveAttribute('data-status-id', String(NEWEST))
})

test('new posts wait after the end, and then follow the last post', async ({ page }) => {
  const { feed } = await homeFeed(page)
  await signInAt(page, readTo(4), { homeOldest: true })
  await openHome(page)
  await expect(cards(page)).toHaveCount(4)
  await page.locator('caribou-nav-rail').getByRole('link', { name: 'Settings' }).first().click()
  await expect(page).toHaveURL(/settings/)
  feed.newest = NEWEST + 2
  await page.goBack()
  await page.getByRole('button', { name: '2 new posts' }).click()
  await expect(cards(page)).toHaveCount(6)
  expect(await ids(page)).toEqual(upTo(NEWEST - 3, 6))
  await expect(page.locator('caribou-timeline li:focus caribou-status-card')).toHaveAttribute('data-status-id', String(NEWEST + 1))
})

test('the trail goes the same way as the list', async ({ page }) => {
  await homeFeed(page)
  await signInAt(page, readTo(100), { homeOldest: true })
  await openHome(page)
  const trail = page.getByRole('slider', { name: 'Your place in Home' })
  await expect(trail).toHaveAttribute('aria-valuenow', '1')
  await trail.focus()
  await page.keyboard.press('End')
  await expect(cards(page).last()).toHaveAttribute('data-status-id', String(NEWEST))
  await expect(trail).toHaveAttribute('aria-valuenow', (await trail.getAttribute('aria-valuemax'))!)
})
