import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type BrowserContext, type Page } from './_fixtures.js'

// Mastodon threads the server cannot read in full, because it has no token
// (#350): a private post, a private reply, a failed context. The server's own
// requests to example.social go to `fixtures/upstream-stub.mjs`, which has
// none of the private posts; the browser's go to `homeServer` below, which
// gives them only to the reader's token.

const __dirname = dirname(fileURLToPath(import.meta.url))
const SERVER = resolve(__dirname, '../../dist/server/server/index.mjs')
const STUB = resolve(__dirname, 'fixtures/upstream-stub.mjs')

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
  storage = mkdtempSync(join(tmpdir(), 'caribou-thread-token-'))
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
const BOB = {
  id: 'b1', username: 'bob', acct: 'bob', display_name: 'Bob Example', url: 'https://example.social/@bob',
  avatar: '', avatar_static: '', header: '', header_static: '', note: '', fields: [], emojis: [],
  followers_count: 0, following_count: 0, statuses_count: 1, locked: false, bot: false,
  discoverable: true, created_at: '2024-01-01T00:00:00.000Z',
}
const status = (id: string, text: string, over: object = {}) => ({
  id, uri: `https://example.social/@bob/${id}`, url: `https://example.social/@bob/${id}`,
  created_at: '2024-01-01T00:00:00.000Z', account: BOB, content: `<p>${text}</p>`,
  visibility: 'public', sensitive: false, spoiler_text: '', media_attachments: [], mentions: [], tags: [], emojis: [],
  reblogs_count: 0, favourites_count: 0, replies_count: 0, language: 'en', in_reply_to_id: null,
  favourited: false, reblogged: false, bookmarked: false, filtered: [], ...over,
})
const POSTS: Record<string, ReturnType<typeof status>> = {
  'private-1': status('private-1', 'for followers only', { visibility: 'private' }),
  'context-down': status('context-down', 'post context-down'),
  'has-private-reply': status('has-private-reply', 'post has-private-reply'),
}
const reply = (to: string) => status('reply-1', 'a reply for you', { in_reply_to_id: to, visibility: 'private' })

/** The reader's server as the browser sees it. Returns the ids it was asked for, with no token or with one. */
async function homeServer(page: Page, state: { gone?: boolean; expired?: boolean; contextDown?: boolean; later?: ReturnType<typeof status>[] } = {}) {
  const asked: { path: string; token: string | null }[] = []
  const own: ReturnType<typeof status>[] = []
  await page.route('https://example.social/**', (route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const json = (code: number, body: unknown) =>
      route.fulfill({ status: code, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const url = new URL(req.url())
    const token = req.headers()['authorization'] ?? null
    asked.push({ path: url.pathname, token })
    if (state.expired) return json(401, { error: 'The access token was revoked' })
    if (token !== 'Bearer TOKEN') return json(404, { error: 'Record not found' })
    if (url.pathname === '/api/v1/statuses' && req.method() === 'POST') {
      const sent = req.postDataJSON() as { status: string; in_reply_to_id: string }
      const mine = status('mine-1', sent.status, { in_reply_to_id: sent.in_reply_to_id })
      own.push(mine)
      return json(200, mine)
    }
    if (url.pathname === '/api/v1/statuses') {
      return json(200, url.searchParams.getAll('id[]').flatMap((id) => POSTS[id] ?? []))
    }
    if (url.pathname === '/api/v1/timelines/home') return json(200, state.gone ? [] : [POSTS['private-1']])
    const m = /^\/api\/v1\/statuses\/([^/]+)(\/context)?$/.exec(url.pathname)
    if (m && state.gone) return json(404, { error: 'Record not found' })
    if (m?.[2] && state.contextDown) return json(500, { error: 'down' })
    if (m && POSTS[m[1]!]) return json(200, m[2] ? { ancestors: [], descendants: [...own, reply(m[1]!), ...(state.later ?? [])] } : POSTS[m[1]!])
    return json(m ? 404 : 200, m ? { error: 'Record not found' } : [])
  })
  return asked
}

async function signIn(page: Page, server = 'example.social') {
  await page.addInitScript(([account, host]) => {
    const userKey = `bob@${host}`
    localStorage.setItem('caribou.users', JSON.stringify([[userKey, {
      userKey, server: host, token: 'TOKEN', vapidKey: '', account, createdAt: 1,
    }]]))
    localStorage.setItem('caribou.activeUserKey', JSON.stringify(userKey))
  }, [BOB, server] as const)
}

// Records whether a text was ever on screen, from the first frame on.
async function watchFor(page: Page, text: string) {
  await page.addInitScript((wanted) => {
    const seen = window as unknown as { sawText: boolean }
    seen.sawText = false
    const visible = (root: Document | ShadowRoot): boolean => [...root.querySelectorAll('*')].some((el) =>
      (el.shadowRoot && visible(el.shadowRoot))
      || (el.localName === 'article' && el.textContent!.includes(wanted) && (el as HTMLElement).checkVisibility()))
    const look = () => { if (visible(document)) seen.sawText = true; requestAnimationFrame(look) }
    requestAnimationFrame(look)
  }, text)
  return () => page.evaluate(() => (window as unknown as { sawText: boolean }).sawText)
}

const cards = (page: Page) => page.locator('caribou-thread caribou-status-card')

test('signed in: a followers-only post opens with the reader\'s token, with no error first', async ({ page, context }) => {
  await withInstance(context)
  await signIn(page)
  const asked = await homeServer(page)
  const sawError = await watchFor(page, 'could not read this post')
  const res = await page.goto(`${base}/@bob@example.social/private-1`)
  const body = await res!.text()
  expect(body).not.toContain('for followers only')
  await settled(page)
  await expect(cards(page)).toHaveCount(2)
  await expect(cards(page).nth(0)).toContainText('for followers only')
  await expect(cards(page).nth(1)).toContainText('a reply for you')
  expect(await sawError()).toBe(false)
  expect(asked.filter((a) => a.path.includes('private-1')).every((a) => a.token === 'Bearer TOKEN')).toBe(true)
  // The server still has nothing of it, for this reader or the next one.
  const again = await (await context.request.get(`${base}/@bob@example.social/private-1`)).text()
  expect(again).not.toContain('for followers only')
})

test('signed in: a post that does not exist ends at a clear error', async ({ page, context }) => {
  await withInstance(context)
  await signIn(page)
  await homeServer(page)
  await page.goto(`${base}/@bob@example.social/gone`)
  await settled(page)
  await expect(page.locator('caribou-thread').getByRole('alert')).toContainText('This post is not available.')
  await expect(page.getByText('Loading…')).toHaveCount(0)
})

test('signed in: the replies only the reader may see join a thread that loads, read once', async ({ page, context }) => {
  await withInstance(context)
  await signIn(page)
  const asked = await homeServer(page)
  await page.goto(`${base}/@bob@example.social/has-private-reply`)
  await settled(page)
  await expect(cards(page)).toHaveCount(2)
  await expect(cards(page).nth(1)).toContainText('a reply for you')
  expect(asked.filter((a) => a.path.endsWith('/context'))).toHaveLength(1)
})

test('signed in: a context the server could not read comes from the reader\'s own read', async ({ page, context }) => {
  await withInstance(context)
  await signIn(page)
  await homeServer(page)
  await page.goto(`${base}/@bob@example.social/context-down`)
  await settled(page)
  await expect(cards(page)).toHaveCount(2)
  await expect(page.locator('caribou-thread').getByRole('alert')).toHaveCount(0)
})

test('signed out: the message, and no request to the server from the browser', async ({ page, context }) => {
  await withInstance(context)
  const asked = await homeServer(page)
  await page.goto(`${base}/@bob@example.social/private-1`)
  await settled(page)
  await expect(page.getByRole('alert')).toContainText('Caribou could not read this post from example.social.')
  await expect(page.getByText('Loading…')).toHaveCount(0)
  expect(asked).toEqual([])
})

test('signed out: a thread without its replies says so, and Retry asks again', async ({ page, context }) => {
  await withInstance(context)
  await page.goto(`${base}/@bob@example.social/context-down`)
  await settled(page)
  await expect(cards(page)).toHaveCount(1)
  await expect(page.locator('caribou-thread').getByRole('alert')).toHaveText('Could not load the rest of this thread.')
  const loaded = page.waitForEvent('load')
  await page.locator('caribou-thread').getByRole('button', { name: 'Retry' }).click()
  await loaded
  await settled(page)
  await expect(cards(page)).toHaveCount(1)
})

test('an account on another server: its token is never sent to the page\'s server', async ({ page, context }) => {
  await withInstance(context)
  await signIn(page, 'other.example')
  const elsewhere: string[] = []
  await page.route('https://other.example/**', (route) => {
    elsewhere.push(new URL(route.request().url()).pathname)
    return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: '[]' })
  })
  const asked = await homeServer(page)
  await page.goto(`${base}/@bob@example.social/private-1`)
  await settled(page)
  await expect(page.getByRole('alert')).toContainText('Caribou could not read this post from example.social.')
  expect(asked).toEqual([])
  expect(elsewhere.filter((p) => p.includes('/statuses'))).toEqual([])
})

const PRIVATE = '/@bob@example.social/private-1'

test('signed in: a private post opened from Home, then Back and Forward; once deleted, Forward says so', async ({ page, context }) => {
  await withInstance(context)
  await signIn(page)
  const state: { gone?: boolean } = {}
  await homeServer(page, state)
  await page.goto(`${base}/home`)
  await settled(page)
  // Gone on a full page load.
  await page.evaluate(() => { (window as unknown as { samePage: boolean }).samePage = true })
  await page.locator('caribou-status-card').filter({ hasText: 'for followers only' }).locator('.permalink time').click()
  await expect(page).toHaveURL(new RegExp(`${PRIVATE}`))
  await expect(cards(page)).toHaveCount(2)
  await expect(cards(page).nth(0)).toContainText('for followers only')
  await page.goBack()
  await expect(page).toHaveURL(/\/home$/)
  await settled(page)
  await page.goForward()
  await expect(cards(page)).toHaveCount(2)
  await page.goBack()
  await expect(page).toHaveURL(/\/home$/)
  await settled(page)
  state.gone = true
  // Past `READER_READ_MS`, without the wait.
  await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 11_000 })
  await page.goForward()
  await expect(page.locator('caribou-thread').getByRole('alert')).toContainText('This post is not available.')
  await expect(cards(page)).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { samePage?: boolean }).samePage)).toBe(true)
})

test('the reader\'s own reply shows last in the open thread, and once after a refetch (#362)', async ({ page, context }) => {
  await withInstance(context)
  await signIn(page)
  const state: { later?: ReturnType<typeof status>[] } = {}
  await homeServer(page, state)
  await page.goto(`${base}/home`)
  await settled(page)
  await page.locator('caribou-status-card').filter({ hasText: 'for followers only' }).locator('.permalink time').click()
  await expect(cards(page)).toHaveCount(2)
  await cards(page).nth(0).getByRole('button', { name: 'Reply' }).click()
  const dialog = page.getByRole('dialog', { name: 'Reply' })
  await dialog.getByRole('textbox', { name: 'Post text' }).fill('my own words')
  await dialog.getByRole('button', { name: /^Reply on / }).click()
  await expect(dialog).toBeHidden()
  await expect(cards(page)).toHaveCount(3)
  await expect(cards(page).nth(1)).toContainText('a reply for you')
  await expect(cards(page).nth(2)).toContainText('my own words')
  await page.goBack()
  await expect(page).toHaveURL(/\/home$/)
  await settled(page)
  state.later = [status('later-1', 'one more reply', { in_reply_to_id: 'private-1' })]
  // Past `READER_READ_MS`, without the wait.
  await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 11_000 })
  await page.goForward()
  // The extra reply shows that the second answer is in the list.
  await expect(cards(page).filter({ hasText: 'one more reply' })).toHaveCount(1)
  await expect(cards(page)).toHaveCount(4)
  for (const [i, text] of ['for followers only', 'a reply for you', 'my own words', 'one more reply'].entries()) {
    await expect(cards(page).nth(i)).toContainText(text)
  }
  await expect(cards(page).filter({ hasText: 'my own words' })).toHaveCount(1)
})

/** Bob, whose token may read the posts, and Carol, whose token may not. */
async function signInTwo(page: Page, active: 'bob' | 'carol') {
  const carol = { ...BOB, id: 'c1', username: 'carol', acct: 'carol', display_name: 'Carol Example' }
  await page.addInitScript(([accounts, name]) => {
    localStorage.setItem('caribou.users', JSON.stringify(accounts.map(([account, token]) => {
      const userKey = `${account.username}@example.social`
      return [userKey, { userKey, server: 'example.social', token, vapidKey: '', account, createdAt: 1 }]
    })))
    localStorage.setItem('caribou.activeUserKey', JSON.stringify(`${name}@example.social`))
  }, [[[BOB, 'TOKEN'], [carol, 'OTHER']] as const, active] as const)
}

test('two accounts on the same server: only the active one\'s token reads, also on Back and Forward', async ({ page, context }) => {
  await withInstance(context)
  await signInTwo(page, 'bob')
  const asked = await homeServer(page)
  const reads = () => asked.filter((a) => a.path.startsWith('/api/v1/statuses/private-1'))
  await page.goto(`${base}/home`)
  await settled(page)
  await page.locator('caribou-status-card').filter({ hasText: 'for followers only' }).locator('.permalink time').click()
  await expect(cards(page)).toHaveCount(2)
  await page.goBack()
  await expect(page).toHaveURL(/\/home$/)
  await settled(page)
  asked.length = 0
  // Past `READER_READ_MS`, without the wait.
  await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 11_000 })
  await page.goForward()
  await expect(cards(page)).toHaveCount(2)
  await expect.poll(() => reads().map((a) => a.path).sort())
    .toEqual(['/api/v1/statuses/private-1', '/api/v1/statuses/private-1/context'])
  expect(asked.every((a) => a.token === 'Bearer TOKEN')).toBe(true)
})

test('a second account that may not read the post gets the message, not the first one\'s copy', async ({ page, context }) => {
  await withInstance(context)
  await signInTwo(page, 'carol')
  const asked = await homeServer(page)
  await page.goto(`${base}${PRIVATE}`)
  await settled(page)
  await expect(page.locator('caribou-thread').getByRole('alert')).toContainText('This post is not available.')
  const reads = asked.filter((a) => a.path.includes('private-1'))
  expect(reads.length).toBeGreaterThan(0)
  expect(reads.every((a) => a.token === 'Bearer OTHER')).toBe(true)
})

test('an expired token: the session ends at the front page, with no error page or Loading… left', async ({ page, context }) => {
  await withInstance(context)
  await signIn(page)
  const asked = await homeServer(page, { expired: true })
  await page.goto(`${base}${PRIVATE}`)
  await expect(page).toHaveURL(`${base}/`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.locator('caribou-thread')).toHaveCount(0)
  expect(asked.some((a) => a.token === 'Bearer TOKEN')).toBe(true)
})

test('signed in: Retry of a failed reply read brings the replies, and keeps the post', async ({ page, context }) => {
  await withInstance(context)
  await signIn(page)
  const state = { contextDown: true }
  await homeServer(page, state)
  await page.goto(`${base}${PRIVATE}`)
  await settled(page)
  await expect(cards(page)).toHaveCount(1)
  await expect(page.locator('caribou-thread').getByRole('alert')).toHaveText('Could not load the rest of this thread.')
  state.contextDown = false
  await page.locator('caribou-thread').getByRole('button', { name: 'Retry' }).click()
  await expect(cards(page)).toHaveCount(2)
  await expect(page.locator('caribou-thread').getByRole('alert')).toHaveCount(0)
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })
  test('the error shows, not Loading…', async ({ page, context }) => {
    await withInstance(context)
    await page.goto(`${base}/@bob@example.social/private-1`)
    await expect(page.getByText('Caribou could not read this post from example.social.')).toBeVisible()
    await expect(page.getByText('Loading…')).toBeHidden()
  })
})
