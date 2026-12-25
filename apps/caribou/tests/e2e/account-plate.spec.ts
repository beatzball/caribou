import { expect, test, type Page } from './_fixtures.js'
import { livePage } from './_server-page.js'
import { BLUESKY_SESSION, MASTODON_SESSION, answerMastodon, blockApp, seedOnce } from './_home-icon.js'
import { expectNoSidewaysScroll, storeTextSize } from './_text-size.js'

// The account plate at the top left (#472): network, handle and server of
// the active account. The head script decides before the first paint whether
// it shows, so nothing in the nav moves when the app starts.

const rail = (page: Page) => page.locator('caribou-nav-rail').first()
const plate = (page: Page) => rail(page).locator('caribou-menu.account')
const homeTop = async (page: Page) => (await rail(page).locator('nav > a[href="/home"]').boundingBox())!.y

const CASES = [
  ['a Mastodon account', MASTODON_SESSION, 'Mastodon', 'Bluesky', '8px'],
  ['a Bluesky account', BLUESKY_SESSION, 'Bluesky', 'Mastodon', '50%'],
] as const

for (const [name, session, word, other, radius] of CASES) {
  test(`${name}: the plate, its network and its avatar's shape are there before the app runs`, async ({ page }) => {
    await blockApp(page)
    await seedOnce(page, [session])
    await page.goto('/home')
    await expect(plate(page).getByText(word, { exact: true })).toBeVisible()
    await expect(plate(page).getByText(other, { exact: true })).toBeHidden()
    await expect(plate(page).locator('[slot="trigger"] .avatar')).toHaveCSS('border-radius', radius)
  })
}

const LINES = [
  ['Mastodon', MASTODON_SESSION, ['@alice', '@example.social']],
  // Dots in the name part too: the break is at the first one.
  ['Bluesky', { ...BLUESKY_SESSION, handle: 'alice.of.example.com' }, ['@alice', '.of.example.com']],
] as const

for (const [word, session, lines] of LINES) {
  test(`${word}: the two handle lines and the network show once the app runs`, async ({ page }) => {
    await answerMastodon(page)
    // The Bluesky session has no stored keys here; its account stays listed.
    await page.route('https://pds.example.test/**', (route) => route.fulfill({ status: 503, body: '' }))
    await seedOnce(page, [session])
    await page.goto('/settings')
    await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
    const menu = livePage(page).locator('caribou-nav-rail caribou-menu.account')
    await expect(menu.locator('.plate-line')).toHaveText([...lines])
    for (const line of lines) await expect(menu.getByText(line, { exact: true })).toBeVisible()
    await expect(menu.getByText(word, { exact: true })).toBeVisible()
    await expect(menu.getByText(word === 'Bluesky' ? 'Mastodon' : 'Bluesky', { exact: true })).toBeHidden()
  })
}

test('signed out: no plate, and no room kept for it', async ({ page }) => {
  await blockApp(page)
  await page.goto('/home')
  await expect(plate(page)).toBeHidden()
  expect(await homeTop(page)).toBeLessThan(20)
})

for (const [width, size] of [[1280, 'md'], [1024, 'xl'], [768, 'md'], [768, 'xl']] as const) {
  test(`${width}px at ${size}: a long handle fits, and nothing moves when the app starts`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await storeTextSize(page, size)
    const name = 'a_very_long_account_name_here'
    const server = 'a-long-community-name.example.social'
    await answerMastodon(page)
    await page.route(`https://${server}/**`, (route) => route.fulfill({ status: 503, body: '' }))
    await seedOnce(page, [{ ...MASTODON_SESSION, userKey: `${name}@${server}`, server }])
    // Hold the app back, so the server's paint can be measured first.
    let start!: () => void
    const held = new Promise<void>((r) => { start = r })
    await page.route((url) => url.pathname === '/_litro/app.js', async (route) => { await held; await route.continue() })
    await page.goto('/settings', { waitUntil: 'commit' })
    await expect(plate(page)).toBeVisible()
    const before = { home: await homeTop(page), plate: await plate(page).boundingBox() }
    start()
    await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
    const live = livePage(page).locator('caribou-nav-rail')
    const menu = live.locator('caribou-menu.account')
    await expect(menu.locator('[slot="trigger"] .sr-only')).toHaveText(`@${name}@${server}`)
    expect((await live.locator('nav > a[href="/home"]').boundingBox())!.y).toBeCloseTo(before.home, 0)
    const after = (await menu.boundingBox())!
    expect(after.height).toBeCloseTo(before.plate!.height, 0)
    const column = (await live.boundingBox())!
    expect(after.x + after.width).toBeLessThanOrEqual(column.x + column.width)
    await expectNoSidewaysScroll(page, `settings at ${width}px`)
    // The button's name says all of it, also where only the avatar shows.
    await expect(menu.getByRole('button', { name: new RegExp(`Accounts Mastodon @${name}@${server}`) })).toBeVisible()
  })
}

test('in the narrow rail every icon is on one line', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 })
  await answerMastodon(page)
  await seedOnce(page, [MASTODON_SESSION])
  await page.goto('/settings')
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  const centers = await livePage(page).locator('caribou-nav-rail').evaluate((el) =>
    [...el.shadowRoot!.querySelectorAll('nav > a')].map((a) => {
      const icon = [...a.querySelectorAll('caribou-icon')].find((i) => i.getBoundingClientRect().width > 0)!
      const r = icon.getBoundingClientRect()
      return Math.round(r.left + r.width / 2)
    }))
  expect(centers.length).toBeGreaterThan(5)
  expect(new Set(centers).size, centers.join(' ')).toBe(1)
})
