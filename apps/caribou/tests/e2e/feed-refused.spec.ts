import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type BrowserContext, type Page } from './_fixtures.js'
import { livePage } from './_server-page.js'
import { onConsoleError } from './_console.js'

// #352: a server that gives its feeds only to a request with a token (app
// README, "A feed that needs a sign-in"). Own test server, with
// `fixtures/feed-refused-stub.mjs` answering its requests. The browser's
// requests to the instance are answered here.

const __dirname = dirname(fileURLToPath(import.meta.url))
const SERVER = resolve(__dirname, '../../dist/server/server/index.mjs')
const STUB = resolve(__dirname, 'fixtures/feed-refused-stub.mjs')
const HOST = 'refuses.example.com'
const RECOVERS = 'recovers.example.com'
const FEEDS = ['/local', '/public', '/tags/cats']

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
  storage = mkdtempSync(join(tmpdir(), 'caribou-feed-refused-'))
  // Any key under `apps:<host>:` opens the instance cookie's gate.
  for (const host of [HOST, RECOVERS]) {
    mkdirSync(join(storage, 'apps', host), { recursive: true })
    writeFileSync(join(storage, 'apps', host, 'e2e-seed'),
      JSON.stringify({ client_id: 'e2e', client_secret: 'e2e', vapid_key: 'e2e', registered_at: 1 }))
  }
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

const withInstance = (context: BrowserContext, value = HOST) => context.addCookies([{
  name: 'caribou.instance', value, domain: 'localhost', path: '/', httpOnly: true, secure: false, sameSite: 'Lax',
}])

async function settled(page: Page) {
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await expect(page.locator('litro-outlet > *')).toHaveCount(1)
}

function trackErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  onConsoleError(page, (m) => {
    if (!/Failed to load resource/.test(m.text())) errors.push(m.text())
  })
  return errors
}

const ACCOUNT = {
  id: 'a1', username: 'alice', acct: 'alice', display_name: 'Alice', url: `https://${HOST}/@alice`,
  avatar: '', avatar_static: '', header: '', header_static: '', note: '', locked: false, bot: false,
  followers_count: 0, following_count: 0, statuses_count: 1, created_at: '2024-01-01T00:00:00.000Z', fields: [], emojis: [],
}
const POST = {
  id: '100', uri: `https://${HOST}/@alice/100`, url: `https://${HOST}/@alice/100`, account: ACCOUNT,
  created_at: '2024-01-01T00:00:00.000Z', content: '<p>only for members</p>', visibility: 'public', sensitive: false,
  spoiler_text: '', media_attachments: [], emojis: [], mentions: [], tags: [], reblogs_count: 0, favourites_count: 0,
  replies_count: 0, favourited: false, reblogged: false, bookmarked: false, language: 'en',
}

for (const path of FEEDS) {
  test(`${path}, signed out: says that the server needs a sign-in`, async ({ page, context }) => {
    const errors = trackErrors(page)
    await withInstance(context)
    await page.goto(`${base}${path}`)
    await settled(page)
    const notice = livePage(page).getByRole('status').filter({ hasText: HOST })
    await expect(notice).toContainText(`${HOST} shows this feed only to people who are signed in.`)
    await expect(livePage(page).getByText("Couldn't load")).toHaveCount(0)
    await expect(livePage(page).getByText('turn on JavaScript')).toBeHidden()
    await notice.getByRole('link', { name: 'Sign in' }).click()
    await expect(page).toHaveURL(`${base}/?add`)
    expect(errors).toEqual([])
  })

  test(`${path}, signed in: the browser loads the feed with the reader's token`, async ({ page, context }) => {
    const errors = trackErrors(page)
    await withInstance(context)
    await page.addInitScript((user) => {
      localStorage.setItem('caribou.users', JSON.stringify([[user.userKey, user]]))
      localStorage.setItem('caribou.activeUserKey', JSON.stringify(user.userKey))
    }, { userKey: `alice@${HOST}`, server: HOST, token: 'TOKEN', vapidKey: '', account: ACCOUNT, createdAt: 1 })
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
    const tokens: Array<string | undefined> = []
    let fail = true
    await page.route(`https://${HOST}/api/**`, (route) => {
      const url = new URL(route.request().url())
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      if (!url.pathname.startsWith('/api/v1/timelines/')) return route.fulfill({ headers: cors, json: [] })
      tokens.push(route.request().headers().authorization)
      if (fail) return route.fulfill({ status: 503, headers: cors, json: { error: 'unavailable' } })
      return route.fulfill({ headers: cors, json: url.searchParams.has('max_id') ? [] : [POST] })
    })
    await page.goto(`${base}${path}`)
    await settled(page)
    // The first try fails. Its Retry asks the instance again.
    const retry = livePage(page).getByRole('button', { name: 'Retry' })
    await expect(retry).toBeVisible()
    fail = false
    await retry.click()
    await expect(livePage(page).getByText('only for members')).toBeVisible()
    expect(new Set(tokens)).toEqual(new Set(['Bearer TOKEN']))
    expect(errors).toEqual([])
  })
}

test('without JavaScript the page says why there is no feed', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  await withInstance(context)
  const page = await context.newPage()
  await page.goto(`${base}/local`)
  await expect(page.getByText('This server shows the feed only to people who are signed in.')).toBeVisible()
  await expect(page.getByText('Loading…')).toBeHidden()
  await context.close()
})

test('Retry on an error page asks the server again', async ({ page, context }) => {
  await withInstance(context, RECOVERS)
  await page.goto(`${base}/local`)
  await settled(page)
  await expect(livePage(page).getByText("Couldn't load /local.")).toBeVisible()
  await livePage(page).getByRole('link', { name: 'Retry' }).click()
  await expect(livePage(page).getByText('No posts yet.')).toBeVisible()
})
