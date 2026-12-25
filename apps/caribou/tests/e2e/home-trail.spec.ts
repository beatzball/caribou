import type { Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from './_fixtures.js'
import { NEWEST, homeFeed, openHome, signInAt, type FeedOpts } from './_home-feed.js'

// The trail beside Home (README, "The trail"), on invented posts.
async function start(page: Page, posts: number, width = 1280, opts: FeedOpts = {}) {
  await page.setViewportSize({ width, height: 900 })
  await page.route('**/api/v1/notifications*', (r) => r.fulfill({ json: [] }))
  const { at } = await homeFeed(page, opts)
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

test('a covered post keeps its author back, and a hidden one is not on the trail', async ({ page }) => {
  const filter = { id: '1', title: 'Fog', context: ['home'], filter_action: 'warn', keywords: [], statuses: [], expires_at: null }
  await start(page, 9, 1280, {
    post: (id) => id === NEWEST - 1 ? { filtered: [{ filter, keyword_matches: ['fog'], status_matches: [] }] } : {},
  })
  const trail = page.getByRole('slider', { name: 'Your place in Home' })
  await expect(card(page, 1).getByText('Hidden by filter')).toBeVisible()
  await trail.focus()
  await page.keyboard.press('ArrowDown')
  await expect(trail).toHaveAttribute('aria-valuetext', /^Post 2 of 9, /)
  await card(page, 1).getByRole('button', { name: /^Show post/ }).click()
  await expect(trail).toHaveAttribute('aria-valuetext', /, \w+ [\w-]+$/)
  // The third post goes: the slider names, scrolls to and focuses the one after it.
  await card(page, 2).evaluate((el) => { (el as unknown as { deleted: boolean }).deleted = true })
  await expect(trail).toHaveAttribute('aria-valuemax', '8')
  await trail.focus()
  await page.keyboard.press('ArrowUp')
  await expect(trail).toHaveAttribute('aria-valuenow', '1')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(trail).toHaveAttribute('aria-valuenow', '3')
  const author = (await card(page, 3).locator('a.author').textContent())!.trim()
  expect(author).toContain((await trail.getAttribute('aria-valuetext'))!.split(', ').at(-1)!)
  await page.keyboard.press('Enter')
  await expect(page.locator('li:focus caribou-status-card')).toHaveAttribute('data-status-id', String(NEWEST - 3))
})

test('more than 45 posts in one hour keep the trail', async ({ page }) => {
  const hour = new Date().setMinutes(0, 0, 0) - 3_600_000
  await start(page, 60, 1280, { at: (id) => hour + 59 * 60_000 - (NEWEST - id) * 55_000 })
  const trail = page.getByRole('slider', { name: 'Your place in Home' })
  await expect(trail).toBeVisible()
  expect(Number(await trail.getAttribute('aria-valuemax'))).toBeGreaterThan(5)
})

test('after a jump, a new layout moves the place with the page', async ({ page }) => {
  await start(page, 20)
  const trail = page.getByRole('slider', { name: 'Your place in Home' })
  await expect(trail).toHaveAttribute('aria-valuemax', '20')
  await trail.focus()
  await page.keyboard.press('PageDown')
  await expect(trail).toHaveAttribute('aria-valuenow', '11')
  const y = await page.evaluate(() => { document.documentElement.style.overflowAnchor = 'none'; return scrollY })
  await card(page, 3).evaluate((el) => { el.style.display = 'block'; el.style.height = '3000px' })
  await expect(trail).toHaveAttribute('aria-valuenow', '4')
  expect(await page.evaluate(() => scrollY)).toBe(y)
})

test('the times are few and do not touch the prints', async ({ page }) => {
  for (const [posts, width] of [[24, 1280], [110, 1440]] as const) {
    await page.unrouteAll()
    await page.addInitScript(() => localStorage.clear())
    await start(page, posts, width)
    await expect(page.locator('caribou-trail text').first()).toBeVisible()
    const { gaps, near } = await page.locator('caribou-trail').evaluate((el) => {
      const all = <T extends Element>(sel: string) => Array.from(el.shadowRoot!.querySelectorAll<T>(sel))
      // From the middle of the print: engines do not agree on the box of a
      // turned shape with a stroke. The drawing is 9.5 to a side, the stroke 1.5.
      const hoofs = all<SVGPathElement>('.hoof').map((h) => {
        const m = h.getScreenCTM()!
        return { left: m.e - 10.25 * Math.hypot(m.a, m.b), y: m.f }
      })
      // The text ends at its anchor: Firefox's box for it is some px wider.
      const texts = all<SVGTextElement>('text').map((t) => {
        const box = t.getBoundingClientRect()
        const end = getComputedStyle(t).textAnchor === 'end' ? t.getScreenCTM()!.e + Number(t.getAttribute('x')) : box.right
        return { top: box.top, bottom: box.bottom, right: end }
      }).sort((a, b) => a.top - b.top)
      const beside = (t: { top: number; bottom: number }) => hoofs.filter((h) => Math.abs(h.y - (t.top + t.bottom) / 2) < 8)
      return {
        gaps: texts.flatMap((t) => beside(t).map((h) => h.left - t.right)),
        near: texts.slice(1).map((t, i) => t.top - texts[i]!.top),
      }
    })
    expect(gaps.length).toBeGreaterThan(1)
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(6)
    expect(Math.min(...near)).toBeGreaterThanOrEqual(39.5)
  }
})

test('a jump to a post that was only read ahead brings it to the reading line', async ({ page }) => {
  // Post 39 is the last of a step of 20: without more rows under it the page could not scroll that far.
  await start(page, 45)
  const trail = page.getByRole('slider', { name: 'Your place in Home' })
  await expect(trail).toHaveAttribute('aria-valuemax', /^\d+$/)
  await trail.focus()
  const max = Number(await trail.getAttribute('aria-valuemax'))
  test.skip(max !== 45, 'the window has room for one print per post')
  await page.keyboard.press('PageDown')
  await page.keyboard.press('PageDown')
  await expect(trail).toHaveAttribute('aria-valuenow', '21')
  for (let i = 0; i < 19; i++) {
    await page.keyboard.press('ArrowDown')
    await expect(trail).toHaveAttribute('aria-valuenow', String(22 + i))
  }
  expect(Math.round((await card(page, 39).boundingBox())!.y)).toBeCloseTo(225, -1)
})
