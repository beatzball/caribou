import type { Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from './_fixtures.js'
import { NEWEST, homeFeed, openHome, signInAt } from './_home-feed.js'

// The trail beside Home (README, "The trail"), on invented posts.
async function start(page: Page, posts: number, width = 1280) {
  await page.setViewportSize({ width, height: 900 })
  await page.route('**/api/v1/notifications*', (r) => r.fulfill({ json: [] }))
  const { at } = await homeFeed(page)
  await signInAt(page, { id: NEWEST - posts, at: at(NEWEST - posts) })
  await openHome(page)
  await expect(page.locator('caribou-feed-size')).toContainText(`${posts} posts`)
}
const card = (page: Page, n: number) => page.locator(`caribou-status-card[data-status-id="${NEWEST - n}"]`)

test('the arrow keys go from post to post, and Enter puts focus on the post', async ({ page }) => {
  await start(page, 12)
  const trail = page.getByRole('slider', { name: 'Your place in Home' })
  await expect(trail).toHaveAttribute('aria-valuemax', '12')
  await expect(trail).toHaveAttribute('aria-valuenow', '1')
  await expect(trail).toHaveAttribute('aria-valuetext', /, \w+ [\w-]+$/)
  await trail.focus()
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('ArrowDown')
    await expect(trail).toHaveAttribute('aria-valuenow', String(i + 2))
  }
  await expect(card(page, 5)).toBeInViewport()
  // The last posts cannot scroll to the reading line; the keys reach them all the same.
  await page.keyboard.press('End')
  await expect(trail).toHaveAttribute('aria-valuenow', '12')
  await page.keyboard.press('ArrowUp')
  await expect(trail).toHaveAttribute('aria-valuenow', '11')
  await page.keyboard.press('Enter')
  await expect(page.locator('li:focus')).toContainText((await card(page, 10).locator('.status-content').textContent())!.trim())
  await page.keyboard.press('j')
  await expect(page.locator('li:focus caribou-status-card')).toHaveAttribute('data-status-id', String(NEWEST - 11))
})

test('it follows the page, a click goes to a time, and a drag goes on', async ({ page }) => {
  await start(page, 20)
  const trail = page.getByRole('slider', { name: 'Your place in Home' })
  const now = async () => Number(await trail.getAttribute('aria-valuenow'))
  await expect(trail).toHaveAttribute('aria-valuenow', '1')
  await page.mouse.move(600, 500)
  await page.mouse.wheel(0, 1200)
  await expect.poll(now).toBeGreaterThan(4)
  const box = (await trail.boundingBox())!
  const x = box.x + box.width - 20
  await page.mouse.move(x, box.y + box.height / 2)
  await page.mouse.down()
  await expect.poll(async () => Math.abs(await now() - 10.5)).toBeLessThan(2)
  await page.mouse.move(x, box.y + 30, { steps: 5 })
  await expect.poll(now).toBe(1)
  await page.mouse.up()
  expect(await page.evaluate(() => scrollY)).toBeLessThan(60)
})

test('many posts are grouped by hour, and it goes to posts that the list does not show yet', async ({ page }) => {
  await start(page, 100)
  const trail = page.getByRole('slider', { name: 'Your place in Home' })
  await expect(trail).toHaveAttribute('aria-valuetext', /posts?$|, \w+ [\w-]+$/)
  expect(Number(await trail.getAttribute('aria-valuemax'))).toBeLessThan(20)
  await expect(card(page, 95)).toHaveCount(0)
  await trail.focus()
  await page.keyboard.press('End')
  await expect(trail).toHaveAttribute('aria-valuenow', (await trail.getAttribute('aria-valuemax'))!)
  await expect(page.getByRole('heading', { name: 'That is all of it.' })).toBeAttached()
  await expect(card(page, 99)).toHaveCount(1)
})

test('it takes no room: hidden where there is none, and nothing moves when it comes', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((r) => { release = r })
  await page.route(/caribou-trail/, async (route) => { await held; await route.continue() })
  await start(page, 12, 1600)
  await expect(page.getByRole('slider')).toHaveCount(0)
  const before = await card(page, 0).boundingBox()
  release()
  const trail = page.getByRole('slider', { name: 'Your place in Home' })
  await expect(trail).toBeVisible()
  const main = (await card(page, 0).boundingBox())!
  expect(main).toEqual(before)
  const nav = (await page.locator('caribou-nav-rail').boundingBox())!
  const box = (await trail.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(nav.x + nav.width)
  expect(box.x + box.width).toBeLessThanOrEqual(main.x + 1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => v.id)).toEqual([])
  await page.setViewportSize({ width: 1100, height: 900 })
  await expect(page.getByRole('slider')).toHaveCount(0)
})

test('a phone does not load it', async ({ page }) => {
  const scripts: string[] = []
  page.on('request', (r) => scripts.push(r.url()))
  await start(page, 12, 390)
  await page.waitForTimeout(500)
  expect(scripts.filter((u) => u.includes('caribou-trail'))).toEqual([])
  await expect(page.locator('caribou-trail')).toHaveCount(0)
})
