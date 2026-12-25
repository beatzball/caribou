import { ACCENT_COLORS } from '../../components/_accent.js'
import { COMPLETE_PAGE_CSP, completeSigninPage } from '../../server/lib/signin-complete-page.js'
import { expect, test, type BrowserContext, type Page, type Route } from './_fixtures.js'
import { onConsoleError } from './_console.js'

// The accent color (Settings > Appearance): six colors, per device, applied
// before the first paint in both themes. The phone layout is in
// accent.mobile.spec.ts.

const INSTANCE = 'example.social'
const USER_KEY = `alice@${INSTANCE}`

const ACCOUNT = {
  id: 'a1', username: 'alice', acct: 'alice', display_name: 'Alice A',
  avatar: '', avatar_static: '', url: `https://${INSTANCE}/@alice`, header: '', header_static: '',
  note: '', followers_count: 0, following_count: 0, statuses_count: 0, locked: false, bot: false,
  discoverable: true, created_at: '2024-01-01T00:00:00.000Z', fields: [], emojis: [],
}

/** `#rrggbb` as the browser reports a computed color. */
const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`

// Seeds one session, once per test, with its theme.
async function signIn(page: Page, context: BrowserContext, theme: 'dark' | 'light') {
  await context.addCookies([{
    name: 'caribou.instance', value: INSTANCE, domain: 'localhost', path: '/',
    httpOnly: true, secure: false, sameSite: 'Lax',
  }])
  await page.addInitScript(({ userKey, instance, theme }) => {
    if (localStorage.getItem('__caribou_test_seeded')) return
    localStorage.setItem('__caribou_test_seeded', '1')
    localStorage.setItem('caribou.activeUserKey', JSON.stringify(userKey))
    localStorage.setItem('caribou.users',
      JSON.stringify([[userKey, { userKey, token: 'TOK', server: instance, vapidKey: 'VK', account: null, createdAt: 1 }]]))
    localStorage.setItem(`caribou.prefs.${userKey}`, JSON.stringify({ theme }))
  }, { userKey: USER_KEY, instance: INSTANCE, theme })
  // The fake token must not get a 401, which would sign the reader out.
  await page.route(new RegExp(`https://${INSTANCE.replace('.', '\\.')}/api/`), (route) => {
    const path = new URL(route.request().url()).pathname
    const body = path === '/api/v1/accounts/verify_credentials' ? ACCOUNT : []
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  })
}

/** Stores an accent before any page script runs, on every load. */
async function storeAccent(page: Page, accent: string) {
  await page.addInitScript((accent) => { localStorage.setItem('caribou.accent', accent) }, accent)
}

// `frame` is null until the first frame with a body.
interface FirstPaint { attr: string | null; accent: string; appRan: boolean; frame: string | null }

// Records, before any of the app's code runs, `data-accent` on <html> and
// the computed `--accent` when the parser first reaches <body>, and whether
// the app had defined its router yet; then `--accent` on the first frame
// that has a body. All must already be the stored color: then no frame was
// painted in blue. (The same idea as `watchFirstPaint` in settings.spec.ts.)
async function watchFirstPaint(page: Page) {
  await page.addInitScript(() => {
    const seen: FirstPaint = { attr: 'unset', accent: '', appRan: true, frame: null }
    ;(window as unknown as { __firstPaint?: FirstPaint }).__firstPaint = seen
    const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
    new MutationObserver((_, obs) => {
      if (!document.body) return
      seen.attr = document.documentElement.getAttribute('data-accent')
      seen.accent = accent()
      seen.appRan = customElements.get('litro-outlet') !== undefined
      obs.disconnect()
    }).observe(document, { childList: true, subtree: true })
    const frame = () => {
      if (!document.body) { requestAnimationFrame(frame); return }
      seen.frame = accent()
    }
    requestAnimationFrame(frame)
  })
}

// `goto` can return before the first frame; wait for the frame to record it.
async function firstPaint(page: Page): Promise<FirstPaint> {
  const handle = await page.waitForFunction(() => {
    const seen = (window as unknown as { __firstPaint?: FirstPaint }).__firstPaint
    return seen && seen.frame !== null ? seen : null
  })
  return handle.jsonValue() as Promise<FirstPaint>
}

const cssAccent = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())
const attr = (page: Page) => page.evaluate(() => document.documentElement.getAttribute('data-accent'))

async function openSettings(page: Page) {
  await page.goto('/settings')
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await expect(page.getByRole('group', { name: 'Accent color' })).toBeVisible()
}

function consoleErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (e) => { errors.push(e.message) })
  onConsoleError(page, (m) => { errors.push(m.text()) })
  return errors
}

for (const theme of ['dark', 'light'] as const) {
  test(`${theme} theme: Purple, picked with the keyboard, applies at once and is the accent before the app runs after a reload`, async ({ page, context }) => {
    const purple = ACCENT_COLORS.purple[theme]
    await signIn(page, context, theme)
    await watchFirstPaint(page)
    const errors = consoleErrors(page)
    await openSettings(page)
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    expect(await attr(page)).toBeNull()
    expect(await cssAccent(page)).toBe(ACCENT_COLORS.blue[theme])

    // One radio group, a name for each color, blue checked.
    const group = page.getByRole('group', { name: 'Accent color' })
    await expect(group.getByRole('radio')).toHaveCount(6)
    for (const name of ['Blue', 'Purple', 'Pink', 'Red', 'Orange', 'Green']) {
      await expect(group.getByRole('radio', { name, exact: true })).toHaveCount(1)
    }
    await expect(group.getByRole('radio', { name: 'Blue' })).toBeChecked()
    // Each swatch is its own color in this theme.
    for (const [id, colors] of Object.entries(ACCENT_COLORS)) {
      await expect(page.locator(`caribou-accent-picker label[data-accent="${id}"] .dot`))
        .toHaveCSS('background-color', rgb(colors[theme]))
    }

    // Native radios: focus the checked one, then an arrow key moves and checks.
    await group.getByRole('radio', { name: 'Blue' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(group.getByRole('radio', { name: 'Purple' })).toBeChecked()
    await expect.poll(() => attr(page)).toBe('purple')
    expect(await cssAccent(page)).toBe(purple)
    expect(await page.evaluate(() => localStorage.getItem('caribou.accent'))).toBe('purple')
    // The focused swatch shows a ring; the sample under the row is already purple.
    const swatch = page.locator('caribou-accent-picker label[data-accent="purple"]')
    await expect(swatch).toHaveCSS('outline-style', 'solid')
    await expect(swatch).toHaveCSS('outline-color', rgb(purple))
    await expect(page.locator('caribou-accent-picker .sample-link')).toHaveCSS('color', rgb(purple))
    await expect(page.locator('caribou-accent-picker .sample-button')).toHaveCSS('background-color', rgb(purple))

    await page.reload()
    await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
    expect(await firstPaint(page)).toEqual({ attr: 'purple', accent: purple, appRan: false, frame: purple })
    await expect(page.getByRole('group', { name: 'Accent color' }).getByRole('radio', { name: 'Purple' })).toBeChecked()
    expect(errors).toEqual([])
  })
}

test('the theme switch keeps the color, in its other shade', async ({ page, context }) => {
  await signIn(page, context, 'dark')
  await storeAccent(page, 'green')
  await openSettings(page)
  expect(await cssAccent(page)).toBe(ACCENT_COLORS.green.dark)
  await page.getByRole('radio', { name: 'Light' }).check()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  expect(await cssAccent(page)).toBe(ACCENT_COLORS.green.light)
  await expect(page.getByRole('group', { name: 'Accent color' }).getByRole('radio', { name: 'Green' })).toBeChecked()
})

test('another open tab follows a change', async ({ page, context }) => {
  await signIn(page, context, 'dark')
  await openSettings(page)
  const other = await context.newPage()
  await other.goto('/about')
  await other.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  expect(await attr(other)).toBeNull()

  const group = page.getByRole('group', { name: 'Accent color' })
  await group.getByRole('radio', { name: 'Orange' }).check()
  // A click shows no focus ring; the check mark and ring say which is on.
  await expect(page.locator('caribou-accent-picker label[data-accent="orange"]')).toHaveCSS('outline-style', 'none')
  await expect.poll(() => attr(other)).toBe('orange')
  expect(await cssAccent(other)).toBe(ACCENT_COLORS.orange.dark)
  await group.getByRole('radio', { name: 'Blue' }).check()
  await expect.poll(() => attr(other)).toBeNull()
})

test('a refused save puts the color back and says so', async ({ page, context }) => {
  await signIn(page, context, 'dark')
  await openSettings(page)
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') }
  })
  const group = page.getByRole('group', { name: 'Accent color' })
  await group.getByRole('radio', { name: 'Red' }).click()
  await expect(page.getByRole('region', { name: 'Appearance' }).getByRole('status')).toHaveText(/Not saved/)
  await expect(group.getByRole('radio', { name: 'Blue' })).toBeChecked()
  expect(await attr(page)).toBeNull()
})

test('pages outside the app shell paint the stored color too', async ({ page, context }) => {
  const orange = ACCENT_COLORS.orange.light
  await signIn(page, context, 'light')
  await storeAccent(page, 'orange')
  await watchFirstPaint(page)

  const notFound = await page.goto('/no-such-page')
  expect(notFound?.status()).toBe(404)
  expect(await firstPaint(page)).toEqual({ attr: 'orange', accent: orange, appRan: false, frame: orange })

  // The sign-in pages have no tokens: their link takes the color from their own rules.
  await page.goto('/signin/done')
  expect((await firstPaint(page)).attr).toBe('orange')
  await expect(page.getByRole('link', { name: 'Return to start' })).toHaveCSS('color', rgb(orange))

  // The sign-in completion page, under its own strict CSP: the accent
  // script runs by its hash.
  const errors = consoleErrors(page)
  const origin = new URL(page.url()).origin
  await page.route(`${origin}/api/signin/callback?code=E2E-OK**`, (route) => route.fulfill({
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': COMPLETE_PAGE_CSP },
    body: completeSigninPage({ token: '', server: INSTANCE, userKey: USER_KEY, vapidKey: '' }),
  }))
  await page.goto('/api/signin/callback?code=E2E-OK&state=S')
  await expect(page.getByText('Something went wrong completing sign-in.')).toBeVisible()
  expect((await firstPaint(page)).attr).toBe('orange')
  await expect(page.getByRole('link', { name: 'Return to start' })).toHaveCSS('color', rgb(orange))
  expect(errors.filter((e) => /Content Security Policy/i.test(e))).toEqual([])
})

// `/` with an active account ends its own document before the tokens, and
// shows the loading screen. Its ring is the reader's color from the first
// frame, and stays that color on the timeline.
test('the loading screen on / and on the timeline is in the stored color', async ({ page, context }) => {
  const green = rgb(ACCENT_COLORS.green.dark)
  await signIn(page, context, 'dark')
  await storeAccent(page, 'green')
  // Hold the timeline, so the screen stays up on /home.
  let asked!: () => void
  const requested = new Promise<void>((r) => { asked = r })
  let held: Route | null = null
  await page.route(/\/api\/v1\/timelines\/home/, (route) => { held = route; asked() })
  // What the ring on `/` is painted with, read as the screen first shows.
  await page.addInitScript(() => {
    if (location.pathname !== '/') return
    new MutationObserver((_, obs) => {
      const bar = document.querySelector('#caribou-splash .cs-bar')
      if (!bar) return
      sessionStorage.setItem('__ring', getComputedStyle(bar).stroke)
      obs.disconnect()
    }).observe(document, { childList: true, subtree: true })
  })
  await page.goto('/')
  await page.waitForURL('**/home')
  await requested
  expect(await page.evaluate(() => sessionStorage.getItem('__ring'))).toBe(green)
  await expect(page.locator('#caribou-splash .cs-bar')).toHaveCSS('stroke', green)
  await held!.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  await expect(page.locator('#caribou-splash')).toHaveCount(0)
})
