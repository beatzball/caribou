import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type BrowserContext, type Page } from './_fixtures.js'

// The address of a Mastodon post opens for a reader who has no account on
// the server its list came from (#356; README, "Post addresses"). The
// server's own requests go to `fixtures/post-permalink-hosts.mjs`: post 99 of
// example.social is post 7 of author.example.com. The browser's go to
// `homeServer` below.

const __dirname = dirname(fileURLToPath(import.meta.url))
const SERVER = resolve(__dirname, '../../dist/server/server/index.mjs')
const STUB = resolve(__dirname, 'fixtures/post-permalink-hosts.mjs')
const CAROL = '/@carol@author.example.com'

test.describe.configure({ mode: 'default' })

let server: ChildProcess | undefined
let storage = ''
let base = ''

function freePort(): Promise<number> {
  return new Promise((res, rej) => {
    const srv = createServer()
    srv.on('error', rej)
    srv.listen(0, () => {
      const addr = srv.address()
      const port = addr && typeof addr === 'object' ? addr.port : 0
      srv.close(() => (port ? res(port) : rej(new Error('no port'))))
    })
  })
}

test.beforeAll(async () => {
  if (!existsSync(SERVER)) throw new Error(`No build at ${SERVER}. Run \`pnpm --filter caribou-app build\` first.`)
  storage = mkdtempSync(join(tmpdir(), 'caribou-post-permalink-'))
  // Any key under `apps:example.social:` opens the cookie gate.
  mkdirSync(join(storage, 'apps/example.social'), { recursive: true })
  writeFileSync(join(storage, 'apps/example.social/e2e-seed'),
    JSON.stringify({ client_id: 'e2e', client_secret: 'e2e', vapid_key: 'e2e', registered_at: 1 }))
  const port = await freePort()
  base = `http://localhost:${port}`
  server = spawn(process.execPath, ['--import', STUB, SERVER], {
    env: { ...process.env, PORT: String(port), STORAGE_DIR: storage },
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

async function withInstance(context: BrowserContext) {
  await context.addCookies([{
    name: 'caribou.instance', value: 'example.social', domain: 'localhost', path: '/',
    httpOnly: true, secure: false, sameSite: 'Lax',
  }])
}

async function settled(page: Page) {
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await expect(page.locator('litro-outlet > *')).toHaveCount(1)
}


const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
}

const account = (acct: string) => ({
  id: 'x1', username: acct.split('@')[0], acct, display_name: acct, url: 'https://author.example.com/@carol',
  avatar: '', avatar_static: '', header: '', header_static: '', note: '', fields: [], emojis: [],
  followers_count: 0, following_count: 0, statuses_count: 1, locked: false, bot: false,
  discoverable: true, created_at: '2024-01-01T00:00:00.000Z',
})

/** The reader's server, for the browser: with the token it has `ids`, by `acct`. Returns the paths it was asked for. */
async function homeServer(page: Page, ids: string[], acct = 'carol@author.example.com') {
  const asked: string[] = []
  await page.route('https://example.social/**', (route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const json = (code: number, body: unknown) =>
      route.fulfill({ status: code, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const { pathname } = new URL(req.url())
    const m = /^\/api\/v1\/statuses\/([^/]+)(\/context)?$/.exec(pathname)
    if (!m) return json(200, [])
    asked.push(pathname)
    if (req.headers()['authorization'] !== 'Bearer TOKEN' || !ids.includes(m[1]!)) return json(404, { error: 'Record not found' })
    return json(200, m[2] ? { ancestors: [], descendants: [] } : {
      id: m[1], uri: 'https://author.example.com/users/carol/statuses/7', url: 'https://author.example.com/@carol/7',
      created_at: '2024-01-01T00:00:00.000Z', account: account(acct), content: '<p>the reader\'s own copy</p>',
      visibility: 'private', sensitive: false, spoiler_text: '', media_attachments: [], mentions: [], tags: [], emojis: [],
      reblogs_count: 0, favourites_count: 0, replies_count: 0, language: 'en', in_reply_to_id: null,
      favourited: false, reblogged: false, bookmarked: false, filtered: [],
    })
  })
  return asked
}

async function signIn(page: Page) {
  // The author's server must never hear from the browser: the token is not its own.
  const leaked: string[] = []
  await page.route('https://author.example.com/**', (route) => { leaked.push(route.request().url()); return route.abort() })
  await page.addInitScript((reader) => {
    localStorage.setItem('caribou.users', JSON.stringify([['bob@example.social', {
      userKey: 'bob@example.social', server: 'example.social', token: 'TOKEN', vapidKey: '', account: reader, createdAt: 1,
    }]]))
    localStorage.setItem('caribou.activeUserKey', JSON.stringify('bob@example.social'))
  }, account('bob'))
  return leaked
}

const cards = (page: Page) => page.locator('caribou-thread caribou-status-card')

test('a link copied from a list opens for a visitor with no account', async ({ page, context }) => {
  await withInstance(context)
  await page.goto(`${base}/public`)
  await settled(page)
  const href = await page.locator('caribou-status-card litro-link.permalink').first().getAttribute('href')
  expect(href).toBe(`${CAROL}/99?origin=7`)
  // With the cookie: the list's server, by its own id.
  await page.goto(`${base}${href}`)
  await settled(page)
  await expect(cards(page)).toContainText('words of carol, by home')
  await context.clearCookies()
  await page.goto(`${base}${href}`)
  await settled(page)
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page)).toContainText('words of carol, by the author')
  await expect(page).toHaveTitle('Thread by carol · Caribou')
  expect((await context.cookies()).filter((c) => c.name === 'caribou.instance')).toEqual([])
})

test('the wrong post on the cookie\'s server is passed over', async ({ page, context }) => {
  await withInstance(context)
  await page.goto(`${base}${CAROL}/55?origin=7`)
  await settled(page)
  await expect(cards(page)).toContainText('words of carol, by the author')
  await expect(page.getByText('words of mallory')).toHaveCount(0)
})

test('signed out: another author\'s post, a bad origin and a refused read all end at a link to the author\'s server', async ({ page }) => {
  for (const [path, href] of [
    ['99?origin=9', 'https://author.example.com/@carol/9'],
    ['99?origin=7x', 'https://author.example.com/@carol'],
    ['99?origin=8', 'https://author.example.com/@carol/8'],
  ]) {
    const res = await page.goto(`${base}${CAROL}/${path}`)
    expect(await res!.text(), path).not.toContain('words of mallory')
    await settled(page)
    await expect(page.getByRole('alert')).toContainText('Caribou could not read this post from author.example.com.')
    await expect(page.getByRole('alert').getByRole('link')).toHaveAttribute('href', href!)
  }
})

test('signed in: the public copy is in the first page, then the reader\'s own copy replaces it', async ({ page, context }) => {
  await withInstance(context)
  const leaked = await signIn(page)
  await homeServer(page, ['42'])
  const res = await page.goto(`${base}${CAROL}/42?origin=7`)
  expect(await res!.text()).toContain('words of carol, by the author')
  await settled(page)
  await expect(cards(page)).toHaveCount(1)
  await expect(cards(page)).toContainText('the reader\'s own copy')
  expect(leaked).toEqual([])
})

test('signed in: with no copy of their own, the public copy stays', async ({ page, context }) => {
  await withInstance(context)
  const leaked = await signIn(page)
  const asked = await homeServer(page, [])
  await page.goto(`${base}${CAROL}/42?origin=7`)
  await settled(page)
  await expect.poll(() => asked.length).toBeGreaterThan(0)
  await expect(cards(page)).toContainText('words of carol, by the author')
  expect(leaked).toEqual([])
})

test('signed in with no cookie: a refused post still opens with the reader\'s token', async ({ page }) => {
  const leaked = await signIn(page)
  await homeServer(page, ['42'])
  await page.goto(`${base}${CAROL}/42?origin=8`)
  await settled(page)
  await expect(cards(page)).toContainText('the reader\'s own copy')
  expect(leaked).toEqual([])
})

test('signed in: their server\'s post by another account is not shown', async ({ page }) => {
  await signIn(page)
  await homeServer(page, ['42'], 'carol@elsewhere.example.com')
  await page.goto(`${base}${CAROL}/42?origin=8`)
  await settled(page)
  await expect(page.getByRole('alert')).toContainText('Caribou could not read this post from author.example.com.')
  await expect(page.getByText('the reader\'s own copy')).toHaveCount(0)
})
