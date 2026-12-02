// Shared by home-icon.spec.ts and home-icon.mobile.spec.ts: the nav's Home
// item shows the active account's network (Mastodon or Bluesky), and the
// house when no account is active. The server renders all three icons; the
// head script (`server/lib/network-head.ts`) puts the network on <html>
// before the first paint, and a style shows one icon.
import { expect, type Page } from './_fixtures.js'
import { ALICE as ALICE_DID } from './_bluesky-auth.js'

export type Shown = 'none' | 'mastodon' | 'bluesky'

export const MASTODON_KEY = 'alice@example.social'
export const BLUESKY_KEY = `${ALICE_DID}@bsky`

export const MASTODON_SESSION = {
  userKey: MASTODON_KEY, server: 'example.social', token: 'TOKEN', vapidKey: '', account: null, createdAt: 1,
}
export const BLUESKY_SESSION = {
  userKey: BLUESKY_KEY, network: 'bluesky', did: ALICE_DID, handle: 'alice.example.com',
  pds: 'https://pds.example.test', generation: 'e2e', account: null, createdAt: 2,
}

/** Stores the sessions, the last one active, once: a later load keeps what the app wrote. */
export async function seedOnce(page: Page, sessions: object[]) {
  await page.addInitScript((sessions) => {
    if (localStorage.getItem('e2e.seeded') === '1') return
    localStorage.setItem('caribou.users', JSON.stringify(sessions.map((s) => [(s as { userKey: string }).userKey, s])))
    localStorage.setItem('caribou.activeUserKey', JSON.stringify((sessions.at(-1) as { userKey: string }).userKey))
    localStorage.setItem('e2e.seeded', '1')
  }, sessions)
}

/** Answers the test Mastodon server: Alice's account, and empty lists. */
export async function answerMastodon(page: Page) {
  const alice = {
    id: 'a1', username: 'alice', acct: 'alice', display_name: 'Alice', avatar: '', avatar_static: '',
    url: 'https://example.social/@alice', header: '', header_static: '', note: '', followers_count: 0,
    following_count: 0, statuses_count: 0, locked: false, bot: false, discoverable: true,
    created_at: '2024-01-01T00:00:00.000Z', fields: [], emojis: [],
  }
  await page.route('https://example.social/api/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/v2/notifications') {
      return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"Not found"}' })
    }
    const body = path === '/api/v1/accounts/verify_credentials' ? alice : []
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  })
}

/**
 * Records `data-network` on <html> when the parser first reaches <body>, on
 * every load, before any of the app's code runs. It must already be the
 * active account's: then no frame was painted with another icon.
 */
export async function watchFirstPaint(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __networkAtBody?: string | null }
    w.__networkAtBody = 'not seen'
    new MutationObserver((_, obs) => {
      if (!document.body) return
      w.__networkAtBody = document.documentElement.getAttribute('data-network')
      obs.disconnect()
    }).observe(document, { childList: true, subtree: true })
  })
}

export async function networkAtFirstPaint(page: Page): Promise<string | null | undefined> {
  return page.evaluate(() => (window as unknown as { __networkAtBody?: string | null }).__networkAtBody)
}

/** The page as the server sent it, with its head scripts but without the app. */
export async function blockApp(page: Page) {
  await page.route((url) => url.pathname === '/_litro/app.js', (route) => route.abort())
}

export const homeLink = (page: Page) =>
  page.locator('caribou-nav-rail').getByRole('link', { name: 'Home', exact: true })

const CLASSES: Record<Shown, string> = { none: 'net-none', mastodon: 'net-mastodon', bluesky: 'net-bluesky' }

/** Exactly one of the Home item's three icons is shown: `shown`. */
export async function expectHomeIcon(page: Page, shown: Shown) {
  const home = homeLink(page)
  await expect(home).toHaveCount(1)
  for (const [name, cls] of Object.entries(CLASSES)) {
    const icon = home.locator(`caribou-icon.${cls}`)
    if (name === shown) await expect(icon, `${name} icon`).toBeVisible()
    else await expect(icon, `${name} icon`).toBeHidden()
  }
  // The shown icon is drawn the size of the other nav icons.
  const box = await home.locator(`caribou-icon.${CLASSES[shown]} svg`).boundingBox()
  const other = await page.locator('caribou-nav-rail').getByRole('link', { name: 'Notifications' })
    .locator('caribou-icon svg').boundingBox()
  expect(box && other && Math.abs(box.width - other.width) < 0.5 && Math.abs(box.height - other.height) < 0.5,
    'same size as the Notifications icon').toBe(true)
}
