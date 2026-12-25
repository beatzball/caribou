import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type BrowserContext, type Page } from './_fixtures.js'

// The theme with nobody signed in (issue 519): the last choice made on this
// device, else the system's setting. Signed in: `settings.spec.ts`.

const INSTANCE = 'example.social'
const USER_KEY = `alice@${INSTANCE}`
const PREFS = `caribou.prefs.${USER_KEY}`
const BG = { light: 'rgb(250, 250, 250)', dark: 'rgb(13, 13, 18)' } as const
const BAR = { light: '#fafafa', dark: '#0d0d12' } as const
type Theme = keyof typeof BG

// The pages a visitor opens, with content from `fixtures/theme-visitor-stub.mjs`,
// and words that show the content is there.
const PAGES: Array<[string, string]> = [
  ['/', 'First bread of the year'],
  ['/@alice', 'I bake bread and count birds'],
  ['/@alice/101', 'How long did it rest?'],
  ['/no-such-page', 'Page not found'],
]

const here = dirname(fileURLToPath(import.meta.url))
const SERVER = resolve(here, '../../dist/server/server/index.mjs')
const STUB = resolve(here, 'fixtures/theme-visitor-stub.mjs')

test.describe.configure({ mode: 'default' })

let server: ChildProcess | undefined
let storage = ''
let base = ''

test.beforeAll(async () => {
  storage = mkdtempSync(join(tmpdir(), 'caribou-theme-visitor-'))
  // Any key under `apps:popular.zz:` opens the cookie gate.
  mkdirSync(join(storage, 'apps/popular.zz'), { recursive: true })
  writeFileSync(join(storage, 'apps/popular.zz/e2e-seed'),
    JSON.stringify({ client_id: 'e2e', client_secret: 'e2e', vapid_key: 'e2e', registered_at: 1 }))
  const port = await new Promise<number>((res) => {
    const srv = createServer()
    srv.listen(0, () => { const { port } = srv.address() as { port: number }; srv.close(() => res(port)) })
  })
  base = `http://localhost:${port}`
  server = spawn(process.execPath, ['--import', STUB, SERVER], {
    env: {
      ...process.env, PORT: String(port), STORAGE_DIR: storage,
      FRONT_PAGE_SERVER: 'popular.zz', BLUESKY_PUBLIC_APPVIEW: 'https://appview.zz',
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  await expect.poll(() => fetch(base).then((r) => r.text(), () => ''), { timeout: 25_000 }).toContain(PAGES[0]![1])
})

test.afterAll(() => {
  server?.kill('SIGTERM')
  if (storage) rmSync(storage, { recursive: true, force: true })
})

/** A visitor of the test server, whose pages show `popular.zz`. */
async function visit(page: Page, context: BrowserContext) {
  await context.addCookies([{
    name: 'caribou.instance', value: 'popular.zz', domain: 'localhost', path: '/',
    httpOnly: true, secure: false, sameSite: 'Lax',
  }])
  await page.route('https://popular.zz/**', (r) => r.fulfill({ status: 404, body: '' }))
  await page.route('https://pictures.zz/**', (r) => r.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><path fill="#1c6b5a" d="M0 0h4v4H0z"/><circle cx="2" cy="2" r="1" fill="#ffd27a"/></svg>',
  }))
}

const ACCOUNT = {
  id: 'a1', username: 'alice', acct: 'alice', display_name: 'Alice A',
  avatar: '', avatar_static: '', url: `https://${INSTANCE}/@alice`, header: '', header_static: '',
  note: '', followers_count: 0, following_count: 0, statuses_count: 0, locked: false, bot: false,
  discoverable: true, created_at: '2024-01-01T00:00:00.000Z', fields: [], emojis: [],
}

/** One signed-in account, stored once per test, with these settings. */
async function signIn(page: Page, context: BrowserContext, prefs?: Record<string, unknown>) {
  await context.addCookies([{
    name: 'caribou.instance', value: INSTANCE, domain: 'localhost', path: '/',
    httpOnly: true, secure: false, sameSite: 'Lax',
  }])
  await page.addInitScript(({ userKey, instance, prefsKey, prefs }) => {
    if (localStorage.getItem('__caribou_test_seeded')) return
    localStorage.setItem('__caribou_test_seeded', '1')
    localStorage.setItem('caribou.activeUserKey', JSON.stringify(userKey))
    localStorage.setItem('caribou.users',
      JSON.stringify([[userKey, { userKey, token: 'TOK', server: instance, vapidKey: 'VK', account: null, createdAt: 1 }]]))
    if (prefs) localStorage.setItem(prefsKey, JSON.stringify(prefs))
  }, { userKey: USER_KEY, instance: INSTANCE, prefsKey: PREFS, prefs: prefs ?? null })
  await page.route(new RegExp(`https://${INSTANCE.replace('.', '\\.')}/api/`), (route) => {
    const path = new URL(route.request().url()).pathname
    return route.fulfill({ json: path === '/api/v1/accounts/verify_credentials' ? ACCOUNT : [] })
  })
}

// Every theme <html> ever had on this page, from before the parser reached
// <body>, and the page colour of the first frame with a body.
async function watchThemes(page: Page) {
  await page.addInitScript(() => {
    const seen: { atBody: string | null; themes: string[]; bg: string } = { atBody: null, themes: [], bg: '' }
    ;(window as unknown as { __themes: typeof seen }).__themes = seen
    const root = document.documentElement
    const note = () => {
      const theme = document.documentElement?.getAttribute('data-theme')
      if (theme && seen.themes.at(-1) !== theme) seen.themes.push(theme)
      if (document.body && seen.atBody === null) seen.atBody = theme ?? 'unset'
    }
    new MutationObserver(note).observe(root ?? document, {
      attributes: true, attributeFilter: ['data-theme'], childList: true, subtree: true,
    })
    const frame = () => {
      if (!document.body) { requestAnimationFrame(frame); return }
      seen.bg = getComputedStyle(document.body).backgroundColor
    }
    requestAnimationFrame(frame)
  })
}

async function open(page: Page, path: string) {
  await page.goto(path)
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
}

/** The page was `theme` from before its first paint, and never anything else. */
async function expectOnly(page: Page, theme: Theme) {
  const seen = await (await page.waitForFunction(() => {
    const seen = (window as unknown as { __themes: { bg: string } }).__themes
    return seen.bg === '' ? null : seen
  })).jsonValue()
  expect(seen).toEqual({ atBody: theme, themes: [theme], bg: BG[theme] })
  await expectNow(page, theme)
}

async function expectNow(page: Page, theme: Theme) {
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
  await expect(page.locator('body')).toHaveCSS('background-color', BG[theme])
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', BAR[theme])
}

const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key)

async function signOut(page: Page) {
  await page.getByRole('region', { name: 'Account' })
    .getByRole('button', { name: `Sign out of @${USER_KEY}` }).click()
  await page.waitForURL((url) => url.pathname === '/')
  await expect.poll(() => stored(page, 'caribou.users')).toBe('[]')
  expect(await stored(page, PREFS)).toBeNull()
}

for (const system of ['light', 'dark'] as const) {
  test.describe(`system ${system}`, () => {
    test.use({ colorScheme: system })

    test('a visitor gets the system theme before the first paint, on every kind of page, with text that can be read', async ({ page, context }) => {
      await visit(page, context)
      await watchThemes(page)
      for (const [path, words] of PAGES) {
        await test.step(path, async () => {
          await open(page, base + path)
          await expect(page.getByText(words).first()).toBeVisible()
          await expectOnly(page, system)
          const { violations } = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze()
          expect(violations).toEqual([])
        })
      }
      // Nobody chose, so nothing is kept.
      expect(await stored(page, 'caribou.theme')).toBeNull()
    })

    const other: Theme = system === 'light' ? 'dark' : 'light'
    test(`a visitor who chose ${other} on this device before keeps it on every kind of page`, async ({ page, context }) => {
      await visit(page, context)
      await page.addInitScript((t) => { localStorage.setItem('caribou.theme', t) }, other)
      await watchThemes(page)
      for (const [path] of PAGES) {
        await test.step(path, async () => {
          await open(page, base + path)
          await expectOnly(page, other)
        })
      }
    })
  })
}

test('a change of the system while the page is open changes the page', async ({ page }) => {
  await open(page, '/about')
  await expectNow(page, 'light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expectNow(page, 'dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expectNow(page, 'light')
})

test('dark chosen in Settings stays after a sign-out, also after a reload', async ({ page, context }) => {
  await signIn(page, context, { theme: 'light' })
  await watchThemes(page)
  await open(page, '/settings')
  await page.getByRole('radio', { name: 'Dark', exact: true }).check()
  await expectNow(page, 'dark')
  await signOut(page)
  await expectNow(page, 'dark')
  await open(page, '/')
  await expectOnly(page, 'dark')
  expect(await stored(page, 'caribou.theme')).toBe('dark')
})

test('a choice from before the device key, only in the account settings, survives a sign-out', async ({ page, context }) => {
  await signIn(page, context, { theme: 'dark' })
  await watchThemes(page)
  await open(page, '/settings')
  await signOut(page)
  await expectNow(page, 'dark')
  await open(page, '/')
  await expectOnly(page, 'dark')
})

test('an account that never chose is dark, and leaves no choice behind', async ({ page, context }) => {
  await signIn(page, context)
  await watchThemes(page)
  await open(page, '/settings')
  await expectOnly(page, 'dark')
  await signOut(page)
  await open(page, '/')
  await expectOnly(page, 'light')
  expect(await stored(page, 'caribou.theme')).toBeNull()
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false, colorScheme: 'light' })
  test('the page is dark, whatever the system says', async ({ page }) => {
    await page.goto('/about')
    await expect(page.locator('body')).toHaveCSS('background-color', BG.dark)
  })
})
