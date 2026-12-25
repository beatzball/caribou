import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from './_fixtures.js'
import { onConsoleError } from './_console.js'

// The popular posts on `/` (app README, "The front page"). Three test
// servers: both networks, Bluesky only, none that answers, and one where
// Bluesky never answers. The stub's first popular posts are broken ones.

const here = dirname(fileURLToPath(import.meta.url))
const SERVER = resolve(here, '../../dist/server/server/index.mjs')
const STUB = resolve(here, 'fixtures/front-page-stub.mjs')

test.describe.configure({ mode: 'default' })

const LONG = `${'w'.repeat(63)}.zz`
const started: ChildProcess[] = []
let storage = ''
let both = '', bluesky = '', none = '', hangs = ''

const freePort = () => new Promise<number>((res) => {
  const srv = createServer()
  srv.listen(0, () => { const { port } = srv.address() as { port: number }; srv.close(() => res(port)) })
})

const html = (url: string) => fetch(url).then((r) => r.text())

/** `ready`: words that the server's page has once its lists are loaded. */
async function start(env: Record<string, string>, ...ready: string[]): Promise<string> {
  const port = await freePort()
  started.push(spawn(process.execPath, ['--import', STUB, SERVER], {
    env: { ...process.env, PORT: String(port), STORAGE_DIR: storage, BLUESKY_PUBLIC_APPVIEW: 'https://appview.zz', ...env },
    stdio: ['ignore', 'ignore', 'inherit'],
  }))
  const base = `http://localhost:${port}`
  await expect.poll(() => fetch(`${base}/api/health`).then((r) => r.ok, () => false), { timeout: 25_000 }).toBe(true)
  await expect.poll(async () => { const page = await html(base); return ready.filter((w) => !page.includes(w)) }, { timeout: 10_000 }).toEqual([])
  return base
}

test.beforeAll(async () => {
  storage = mkdtempSync(join(tmpdir(), 'caribou-front-page-'));
  [both, bluesky, none, hangs] = await Promise.all([
    start({ FRONT_PAGE_SERVER: 'popular.zz' }, 'First bread', 'Tea first'), start({ FRONT_PAGE_SERVER: '' }, 'Tea first'),
    start({ FRONT_PAGE_SERVER: 'https://not a name', E2E_APPVIEW_DOWN: '1' }),
    start({ FRONT_PAGE_SERVER: LONG, E2E_APPVIEW_HANGS: '1' }),
  ]) as [string, string, string, string]
})
test.afterAll(() => {
  for (const s of started) s.kill('SIGTERM')
  if (storage) rmSync(storage, { recursive: true, force: true })
})

test.beforeEach(async ({ page }) => {
  await page.route('https://pictures.zz/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="1"/>' }))
})

async function open(page: Page, base: string) {
  await page.goto(base)
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await expect(page.locator('litro-outlet > *')).toHaveCount(1)
}

test('three posts of each network, named in words, and none that should stay out', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  onConsoleError(page, (m) => errors.push(m.text()))
  // As the server sent it, with the page data: the app has changed nothing yet.
  const sent = await html(both)
  expect(sent).not.toContain('SECRET')
  for (const words of ['First bread', 'The birds came back', 'a good book about maps', 'I walked along', 'Tea first', 'the warm spot']) expect(sent).toContain(words)
  const asked: string[] = []
  page.on('request', (r) => asked.push(new URL(r.url()).host))
  await open(page, both)
  await expect(page.getByRole('heading', { name: 'What people read today' })).toBeVisible()
  await expect(page.getByText('posts that are popular on popular.zz, a Mastodon server, and posts from Bluesky')).toBeVisible()
  await expect(page.getByRole('article').locator('strong')).toHaveText(['Alice', 'Erin', 'Bob', 'Frank', 'Carol', 'Grace'])
  await expect(page.getByRole('img', { name: 'A hill in snow' })).toBeAttached()
  await expect(page.getByRole('link', { name: 'Open the post by Alice' })).toHaveAttribute('href', '/@alice@popular.zz/100')
  await expect(page.getByRole('link', { name: 'Open the post by Erin' })).toHaveAttribute('href', '/@erin.example.com/3kfront0')
  expect(await page.content()).not.toContain('SECRET')
  // The browser asks only this server, and for the pictures.
  expect([...new Set(asked)].sort()).toEqual([new URL(both).host, 'pictures.zz'].sort())
  expect(errors).toEqual([])
})

test('with no Mastodon server: six from Bluesky', async ({ page }) => {
  await open(page, bluesky)
  await expect(page.getByRole('article')).toHaveCount(6)
  await expect(page.getByText("These are posts from Bluesky's public Discover feed.")).toBeVisible()
  await expect(page.getByText('a Mastodon server')).toHaveCount(0)
})

test('when no list comes: only the sign-in, no error; the same on /?add', async ({ page }) => {
  for (const url of [none, `${both}/?add`]) {
    await open(page, url)
    await expect(page.getByLabel('Sign in with your handle or server')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'What people read today' })).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
  }
})

test('a source that never answers holds nothing up, and the other one shows', async ({ page }) => {
  // Each read is a page of its own: none of them waits for the list.
  for (let i = 0; i < 3; i++) {
    const from = Date.now()
    expect(await html(hangs)).toContain('id="account"')
    expect(Date.now() - from).toBeLessThan(700)
  }
  await open(page, hangs)
  await expect(page.getByRole('article').locator('strong')).toHaveText(['Alice', 'Bob', 'Carol'])
  await expect(page.getByLabel('Sign in with your handle or server')).toBeVisible()
})

for (const theme of ['dark', 'light']) {
  test(`a very long server name wraps on a small phone with the largest text (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 })
    await open(page, hangs)
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; document.documentElement.dataset.textSize = 'xl' }, theme)
    const source = page.getByText(`popular on ${LONG}`)
    await expect(source).toBeVisible()
    expect(await source.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })
  test('the posts and their links are in the page', async ({ page }) => {
    await page.goto(both)
    await expect(page.getByRole('article')).toHaveCount(6)
    await expect(page.getByRole('link', { name: 'Open the post by Alice' })).toBeVisible()
  })
})
