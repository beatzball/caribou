import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type BrowserContext, type Page } from './_fixtures.js'

// "Sign out on all devices" (#365; README). Own test server: its requests to
// the readers' servers are answered by `fixtures/signout-all-stub.mjs`, the
// browser's by `context.route`. No real server and no real token.

const here = dirname(fileURLToPath(import.meta.url))
const SERVER = resolve(here, '../../dist/server/server/index.mjs')
const STUB = resolve(here, 'fixtures/signout-all-stub.mjs')
const HOSTS = ['ends.example.com', 'down.example.com', 'keeps.example.com']
const SHOTS = process.env.SHOTS_DIR

test.describe.configure({ mode: 'default' })

let server: ChildProcess | undefined
let storage = ''
let base = ''

function freePort(): Promise<number> {
  return new Promise((res, rej) => {
    const srv = createServer()
    srv.on('error', rej)
    srv.listen(0, () => {
      const { port } = srv.address() as { port: number }
      srv.close(() => res(port))
    })
  })
}

test.beforeAll(async () => {
  storage = mkdtempSync(join(tmpdir(), 'caribou-signout-all-'))
  const port = await freePort()
  base = `http://localhost:${port}`
  for (const host of HOSTS) {
    // The key `apps:<host>:<origin>`, as the storage driver files it.
    const dir = join(storage, 'apps', host, 'http', 'localhost')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, String(port)),
      JSON.stringify({ client_id: 'CID', client_secret: 'e2e', vapid_key: '', registered_at: 1 }))
  }
  server = spawn(process.execPath, ['--import', STUB, SERVER], {
    env: { ...process.env, PORT: String(port), STORAGE_DIR: storage, PUBLIC_BASE_URL: base },
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  const start = Date.now()
  for (;;) {
    try { if ((await fetch(`${base}/api/health`)).ok) break } catch { /* not up yet */ }
    if (Date.now() - start > 15_000) throw new Error('test server did not start')
    await new Promise((r) => setTimeout(r, 200))
  }
})
test.afterAll(() => {
  server?.kill('SIGTERM')
  if (storage) rmSync(storage, { recursive: true, force: true })
})

const session = (userKey: string) => ({
  userKey, server: userKey.split('@')[1]!, token: `T-${userKey}`, generation: `G-${userKey}`, clientId: 'CID',
  vapidKey: '', account: null, createdAt: 1,
})

// The first of `keys` is active.
async function setup(context: BrowserContext, keys: string[]) {
  await context.addInitScript((sessions) => {
    if (localStorage.getItem('__seeded')) return
    localStorage.setItem('__seeded', '1')
    localStorage.setItem('caribou.users', JSON.stringify(sessions.map((s) => [s.userKey, s])))
    localStorage.setItem('caribou.activeUserKey', JSON.stringify(sessions[0]!.userKey))
  }, keys.map(session))
  await context.route(/https:\/\/[a-z]+\.example\.com\/api\//, (route) => {
    const url = new URL(route.request().url())
    const name = (route.request().headers()['authorization'] ?? '').replace('Bearer T-', '').split('@')[0]!
    const body = url.pathname.endsWith('/verify_credentials') ? {
      id: name, username: name, acct: name, display_name: name, avatar: '', avatar_static: '', header: '',
      header_static: '', url: `https://${url.host}/@${name}`, note: '', followers_count: 0, following_count: 0,
      statuses_count: 0, locked: false, bot: false, discoverable: true, created_at: '2024-01-01T00:00:00.000Z',
      fields: [], emojis: [],
    } : []
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  })
}

async function open(page: Page, path = '/settings') {
  await page.goto(`${base}${path}`)
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await expect(page.locator('litro-outlet > *')).toHaveCount(1)
}

const part = (page: Page) => page.locator('caribou-signout-all')
const button = (page: Page, key: string) => part(page).getByRole('button', { name: `End this sign-in of @${key}` })
const stored = (page: Page) => page.evaluate(() =>
  (JSON.parse(localStorage.getItem('caribou.users') ?? '[]') as [string][]).map(([k]) => k))

async function confirm(page: Page, key: string) {
  await button(page, key).click()
  const ask = page.getByRole('dialog', { name: `End this sign-in of @${key}?` })
  await expect(ask).toContainText('Another sign-in can stay')
  await ask.getByRole('button', { name: 'End this sign-in' }).click()
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  for (const scheme of ['dark', 'light'] as const) {
    await page.evaluate((t) => { document.documentElement.setAttribute('data-theme', t) }, scheme)
    for (const [size, width, height] of [['phone', 390, 844], ['desktop', 1280, 900]] as const) {
      await page.setViewportSize({ width, height })
      const target = part(page).or(page.locator('caribou-error-banner')).first()
      await target.evaluate((el) => { el.scrollIntoView({ block: 'center' }) })
      await page.screenshot({ path: join(SHOTS, `${name}-${size}-${scheme}.png`) })
    }
  }
  await page.setViewportSize({ width: 1280, height: 720 })
}

test('a sign-in ends at the server, then here and in the other tab; the start page says what it did', async ({ context }) => {
  const alice = 'alice@ends.example.com'
  await setup(context, [alice])
  const [one, two] = [await context.newPage(), await context.newPage()]
  await open(two, '/home')
  await open(one)
  let calls = 0
  one.on('request', (r) => {
    if (!r.url().endsWith('/api/signout-all')) return
    calls++
    expect(r.url()).not.toContain('T-')
  })
  await shot(one, 'settings')
  await button(one, alice).click()
  await shot(one, 'question')
  await one.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  expect(calls).toBe(0)
  await confirm(one, alice)
  // Busy: a second click does nothing.
  await button(one, alice).click({ force: true })
  await one.waitForURL((u) => u.pathname === '/')
  await two.waitForURL((u) => u.pathname === '/')
  expect(calls).toBe(1)
  expect(await stored(one)).toEqual([])
  const said = one.locator('litro-outlet').getByRole('status').filter({ hasText: `Signed out of @${alice} here` })
  await expect(said).toContainText('Another sign-in can stay')
  await expect(said.getByRole('link')).toHaveAttribute('href', 'https://ends.example.com/oauth/authorized_applications')
  await shot(one, 'done')
  await one.reload()
  await expect(one.locator('caribou-error-banner').first()).toBeAttached()
  await expect(said).toHaveCount(0)
})

test('a second account on the same server stays, and Settings says what ended', async ({ context }) => {
  const [alice, bob] = ['alice@ends.example.com', 'bob@ends.example.com']
  await setup(context, [alice, bob])
  const page = await context.newPage()
  await open(page)
  await confirm(page, alice)
  await expect(part(page).getByRole('status')).toContainText(`Signed out of @${alice} here`)
  await expect(button(page, bob)).toBeVisible()
  await expect(button(page, alice)).toHaveCount(0)
  expect(await stored(page)).toEqual([bob])
  // Said once: not again on the next visit inside the app.
  await page.locator('caribou-nav-rail').getByRole('link', { name: /^Bookmarks/ }).click()
  await page.waitForURL('**/bookmarks')
  await page.locator('caribou-nav-rail').getByRole('link', { name: /^Settings/ }).click()
  await page.waitForURL('**/settings')
  await expect(button(page, bob)).toBeVisible()
  await expect(part(page).getByRole('status')).toHaveText('')
})

test('an account that is not active ends with no page load, and focus goes to the result', async ({ context }) => {
  const [alice, bob] = ['alice@ends.example.com', 'bob@ends.example.com']
  await setup(context, [alice, bob])
  const page = await context.newPage()
  await open(page)
  await page.evaluate(() => { (window as unknown as { same: boolean }).same = true })
  await confirm(page, bob)
  await expect(part(page).getByRole('status')).toContainText(`Signed out of @${bob} here`)
  await expect(part(page).getByRole('status')).toBeFocused()
  expect(await page.evaluate(() => (window as unknown as { same?: boolean }).same)).toBe(true)
  expect(await stored(page)).toEqual([alice])
})

test('no answer: still signed in, and Retry works', async ({ context }) => {
  const carol = 'carol@down.example.com'
  await setup(context, [carol])
  const page = await context.newPage()
  await open(page)
  await confirm(page, carol)
  await expect(part(page).getByRole('alert')).toContainText('not confirmed')
  expect(await stored(page)).toEqual([carol])
  await shot(page, 'no-answer')
  const retry = part(page).getByRole('button', { name: `Retry for @${carol}` })
  // Caribou's own server says no this time: focus stays on Retry.
  let answer!: () => void
  const held = new Promise<void>((r) => { answer = r })
  await page.route('**/api/signout-all', async (route) => { await held; await route.fulfill({ status: 429, body: '' }) }, { times: 1 })
  await retry.focus()
  await page.keyboard.press('Enter')
  await expect(retry).toHaveAttribute('aria-busy', 'true')
  await expect(part(page).getByRole('button', { name: `Sign out only here: @${carol}` })).toBeDisabled()
  answer()
  await expect(retry).not.toHaveAttribute('aria-busy', 'true')
  await expect(part(page).getByRole('alert')).toContainText('not confirmed')
  await expect(retry).toBeFocused()
  await retry.click()
  await page.waitForURL((u) => u.pathname === '/')
  expect(await stored(page)).toEqual([])
})

test('focus stays where the reader moved it while a sign-out runs', async ({ context }) => {
  const [alice, bob] = ['alice@ends.example.com', 'bob@ends.example.com']
  await setup(context, [alice, bob])
  const page = await context.newPage()
  await open(page)
  let answer!: () => void
  const held = new Promise<void>((r) => { answer = r })
  await page.route('**/api/signout-all', async (route) => { await held; await route.continue() })
  await confirm(page, bob)
  await expect(button(page, bob)).toHaveAttribute('aria-busy', 'true')
  await button(page, alice).focus()
  answer()
  await expect(part(page).getByRole('status')).toContainText(`Signed out of @${bob} here`)
  await expect(button(page, alice)).toBeFocused()
})

test('refused: the way by hand, and a sign-out only here; it fits a small phone', async ({ context }) => {
  const dave = 'dave@keeps.example.com'
  await setup(context, [dave])
  const page = await context.newPage()
  await open(page)
  await confirm(page, dave)
  const alert = part(page).getByRole('alert')
  await expect(alert.getByRole('link', { name: 'Authorized apps on keeps.example.com' })).toBeVisible()
  expect(await stored(page)).toEqual([dave])
  await shot(page, 'refused')
  await page.setViewportSize({ width: 320, height: 640 })
  await page.evaluate(() => { document.documentElement.setAttribute('data-text-size', 'xl') })
  expect(await part(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await part(page).getByRole('button', { name: `Sign out only here: @${dave}` }).click()
  await page.waitForURL((u) => u.pathname === '/')
  expect(await stored(page)).toEqual([])
})
