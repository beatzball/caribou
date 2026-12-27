import { expect, test, type Page } from './_fixtures.js'
import { NEWEST, USER_KEY, homeFeed, openHome, signInAt, status } from './_home-feed.js'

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

for (const how of ['chosen before', 'pressed']) {
  test(`more than 400 posts: the list starts 400 back and goes on from there (${how})`, async ({ page }) => {
    await homeFeed(page)
    await signInAt(page, { id: 1, at: Date.now() - 9e9 }, how === 'pressed' ? {} : { homeOldest: true })
    await openHome(page)
    if (how === 'pressed') {
      await expect(page.locator('caribou-feed-size p')).toHaveText('That is a lot to read.')
      await choice(page).press('Enter')
    }
    await expect(page.locator('caribou-feed-size h2')).toHaveText('At least 399 posts since you last caught up')
    await expect(page.locator('caribou-feed-size p')).toHaveText('That is a lot, so this starts 399 posts back. Older ones are after the last post.')
    await expect(cards(page)).toHaveCount(40)
    expect(await ids(page)).toEqual(upTo(NEWEST - 398, 40))
    expect(await place(page)).toBe(1)
    await page.mouse.move(600, 400)
    await page.mouse.wheel(0, 900)
    await expect.poll(() => place(page)).toBeGreaterThan(NEWEST - 399)
    // The next load goes on after what was read.
    const next = await place(page) + 1
    await page.evaluate(() => { history.scrollRestoration = 'manual' })
    await page.reload()
    await expect(cards(page).first()).toHaveAttribute('data-status-id', String(next))
  })
}

test('new posts wait after the end, and then follow the last post', async ({ page }) => {
  const { feed } = await homeFeed(page)
  await signInAt(page, readTo(4), { homeOldest: true })
  await openHome(page)
  await expect(cards(page)).toHaveCount(4)
  await page.locator('caribou-nav-rail').getByRole('link', { name: 'Settings' }).first().click()
  await expect(page).toHaveURL(/settings/)
  feed.newest = NEWEST + 2
  await page.goBack()
  await page.getByRole('button', { name: '2 new posts' }).press('Enter')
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

const place = (page: Page) => page.evaluate((k) =>
  Number((JSON.parse(localStorage.getItem(`caribou.prefs.${k}`)!) as { homePlace: { place: { id: string } } }).homePlace.place.id), USER_KEY)

for (const [name, posts, key, times] of [
  ['inside the rows', 35, 'PageDown', 2], ['across the steps', 45, 'PageDown', 4], ['to the end', 35, 'End', 1],
] as const) {
  test(`a jump on the trail saves the post before the one it lands on: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await homeFeed(page)
    await signInAt(page, readTo(posts), { homeOldest: true })
    await openHome(page)
    const trail = page.getByRole('slider', { name: 'Your place in Home' })
    await expect(trail).toHaveAttribute('aria-valuemax', String(posts))
    await trail.focus()
    let now = 1
    for (let i = 0; i < times; i++) {
      await page.keyboard.press(key)
      now = key === 'End' ? posts : now + 10
      await expect(trail).toHaveAttribute('aria-valuenow', String(now))
    }
    await page.waitForTimeout(400)
    // Print n is post NEWEST - posts + n; the one before it is the place.
    expect(await place(page)).toBe(NEWEST - posts + now - 1)
    if (key !== 'End') return
    // The reader goes on alone: now the end says that all is read.
    await page.mouse.move(600, 500)
    await page.mouse.wheel(0, 400)
    await expect.poll(() => place(page)).toBe(NEWEST)
  })
}

test('older posts open when the place is in the last page that was read ahead', async ({ page }) => {
  // 35 posts in all: 20, then a last page of 15 with the place in it.
  const { at } = await homeFeed(page)
  await page.route('**/api/v1/timelines/home*', (route) => {
    const q = new URL(route.request().url()).searchParams
    if (q.get('min_id')) return route.fulfill({ json: [] })
    const top = q.get('max_id') ? Number(q.get('max_id')) - 1 : NEWEST
    const all = Array.from({ length: Math.max(0, top - (NEWEST - 35)) }, (_, i) => status(top - i, at(top - i)))
    return route.fulfill({ json: all.slice(0, Number(q.get('limit') ?? 20)) })
  })
  await signInAt(page, readTo(25), { homeOldest: true })
  await openHome(page)
  await expect(cards(page)).toHaveCount(25)
  await end(page).getByRole('button', { name: 'Show older posts' }).press('Enter')
  await expect(cards(page)).toHaveCount(35)
  expect((await ids(page)).slice(25)).toEqual(upTo(NEWEST - 34, 10).reverse())
  await expect(page.locator('caribou-timeline li:focus caribou-status-card')).toHaveAttribute('data-status-id', String(NEWEST - 25))
})
