import { expect, test, type Page } from './_fixtures.js'
import { installFixtureAuth, loopbackOrigin, waitForSignedInHome } from './_bluesky-auth.js'
import {
  BLUESKY_SESSION, MASTODON_SESSION, answerMastodon, blockApp, expectHomeIcon, networkAtFirstPaint, seedOnce,
  watchFirstPaint, type Shown,
} from './_home-icon.js'

// The nav's Home item shows the active account's network: the Mastodon
// icon, the Bluesky icon, or with no account the house. The phone bar is in
// home-icon.mobile.spec.ts.

const FIRST_PAINT: Array<[string, object[], Shown]> = [
  ['signed out', [], 'none'],
  ['a Mastodon account', [MASTODON_SESSION], 'mastodon'],
  ['a Bluesky account', [BLUESKY_SESSION], 'bluesky'],
]

for (const [name, sessions, shown] of FIRST_PAINT) {
  test(`${name}: Home shows its icon from the first paint, before the app runs`, async ({ page }) => {
    await blockApp(page)
    if (sessions.length) await seedOnce(page, sessions)
    await watchFirstPaint(page)
    await page.goto('/home')
    expect(await networkAtFirstPaint(page)).toBe(shown === 'none' ? null : shown)
    await expectHomeIcon(page, shown)
  })
}

const accountMenu = (page: Page) => page.locator('caribou-nav-rail caribou-menu.account')

// Switches account from the account menu. The page the reader is on shows
// the new icon as soon as the account changes, before the next page loads;
// the next page paints it first. The old page writes what it showed to
// sessionStorage, which the same tab keeps across the load.
async function switchTo(page: Page, name: RegExp, shown: Shown) {
  await page.evaluate(() => {
    sessionStorage.removeItem('e2e.switched')
    const findRail = (root: ParentNode): Element | null => {
      for (const el of root.querySelectorAll('*')) {
        if (el.localName === 'caribou-nav-rail') return el
        const inner = el.shadowRoot && findRail(el.shadowRoot)
        if (inner) return inner
      }
      return null
    }
    const html = document.documentElement
    new MutationObserver(() => {
      const icons = findRail(document)!.shadowRoot!.querySelectorAll('a[href="/home"] caribou-icon')
      sessionStorage.setItem('e2e.switched', JSON.stringify({
        network: html.getAttribute('data-network'),
        shown: [...icons].filter((i) => getComputedStyle(i).display !== 'none').map((i) => i.className),
      }))
    }).observe(html, { attributes: true, attributeFilter: ['data-network'] })
  })
  const loaded = page.waitForEvent('load')
  await accountMenu(page).locator('.trigger').click()
  await accountMenu(page).getByRole('button', { name }).click()
  await loaded
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  expect(JSON.parse(await page.evaluate(() => sessionStorage.getItem('e2e.switched') ?? 'null')), 'the page left')
    .toEqual({ network: shown, shown: [`icon net-${shown}`] })
  expect(await networkAtFirstPaint(page)).toBe(shown)
  await expectHomeIcon(page, shown)
}

test.describe('with the app running', () => {
  // Playwright's WebKit build on macOS hangs the page when it stores a
  // CryptoKey in IndexedDB, and the Bluesky SDK stores its DPoP key there
  // (as in bluesky-signin.spec.ts). CI runs WebKit on Linux.
  test.skip(({ browserName }) => browserName === 'webkit' && process.platform === 'darwin',
    'Playwright WebKit on macOS hangs storing a CryptoKey in IndexedDB')

  test('Home follows a sign-in and a switch each way, on the page and on the next one', async ({ page, baseURL }) => {
    const origin = loopbackOrigin(baseURL)
    await installFixtureAuth(page)
    await answerMastodon(page)
    // This deployment has no app for the test server; the cookie is not what this test checks.
    await page.route(`${origin}/api/instance`, (route) => route.fulfill({ status: 204 }))
    await seedOnce(page, [MASTODON_SESSION])
    await watchFirstPaint(page)

    await page.goto(`${origin}/home`)
    await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
    expect(await networkAtFirstPaint(page)).toBe('mastodon')
    await expectHomeIcon(page, 'mastodon')

    // Add a Bluesky account: the sign-in lands on /home as it.
    await page.goto(`${origin}/?add`)
    await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
    await page.getByRole('tab', { name: 'Bluesky' }).click()
    await page.getByLabel('Bluesky handle').fill('alice.example.com')
    await page.getByRole('tabpanel', { name: 'Bluesky' }).getByRole('button', { name: 'Sign in' }).click()
    await waitForSignedInHome(page, origin)
    expect(await networkAtFirstPaint(page)).toBe('bluesky')
    await expectHomeIcon(page, 'bluesky')

    await switchTo(page, /^Switch to .*@alice@example\.social/, 'mastodon')
    await switchTo(page, /^Switch to .*@alice\.example\.com/, 'bluesky')
  })
})
