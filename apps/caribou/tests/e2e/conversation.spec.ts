import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type BrowserContext, type Page } from './_fixtures.js'

// "In this conversation" (README). The server's own requests go to
// `fixtures/upstream-stub.mjs`: a thread of three people, one from another
// server, one of many people.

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
  storage = mkdtempSync(join(tmpdir(), 'caribou-conversation-'))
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


const side = (page: Page) => page.locator('caribou-conversation')
const person = (page: Page, name: string) => side(page).getByRole('button', { name })
const rows = (page: Page) => page.locator('caribou-thread li')

async function open(page: Page, context: BrowserContext, id: string, width = 1280) {
  await page.setViewportSize({ width, height: 800 })
  await withInstance(context)
  await page.route('https://example.social/**', (r) => r.fulfill({ status: 404, body: '' }))
  await page.goto(`${base}/@${id === 'talk-far' ? 'carol@far.example.com' : 'alice'}/${id}`)
  await settled(page)
}

// The least contrast of the text a dimmed post shows, on the page's own color.
const leastContrast = (page: Page) => rows(page).nth(1).evaluate((li) => {
  const lum = (c: string) => {
    const [r, g, b] = c.match(/[\d.]+/g)!.map(Number).map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  }
  const bg = lum(getComputedStyle(document.documentElement).backgroundColor)
  let least = 21
  const walk = (root: ParentNode) => root.querySelectorAll('*').forEach((el) => {
    if (el.shadowRoot) walk(el.shadowRoot)
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) || !el.checkVisibility()) return
    const fg = lum(getComputedStyle(el).color)
    least = Math.min(least, (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05))
  })
  walk(li)
  return least
})

test('lists who wrote, with no request from the browser, and moves nothing', async ({ page, context }) => {
  const asked: string[] = []
  page.on('request', (r) => { if (['fetch', 'xhr'].includes(r.resourceType())) asked.push(r.url()) })
  // The app waits, so the server's own paint can be measured first.
  let start!: () => void
  const held = new Promise<void>((r) => { start = r })
  await page.route(/\/_litro\/.*\.js/, async (route) => { await held; return route.continue() })
  await page.setViewportSize({ width: 1280, height: 800 })
  await withInstance(context)
  await page.goto(`${base}/@alice/talk`, { waitUntil: 'commit' })
  await expect(side(page).getByRole('listitem')).toHaveCount(3)
  const places = () => side(page).getByRole('listitem').evaluateAll((all) => all.map((li) => JSON.stringify(li.getBoundingClientRect())))
  const painted = await places()
  start()
  await settled(page)
  await expect(person(page, 'Bob Example')).toBeEnabled()
  expect(await places()).toEqual(painted)
  await expect(side(page).getByRole('listitem')).toHaveCount(3)
  await expect(person(page, 'Alice Example @alice, Started it, 2 posts')).toBeVisible()
  await expect(person(page, 'Bob Example @bob, 1 post')).toBeVisible()
  await expect(side(page)).toContainText('3 people, 4 posts.')
  await expect(side(page)).not.toContainText('may not have')
  // The app reads the page data and its own version; nothing about these people.
  expect(asked.filter((u) => !u.startsWith(base))).toEqual([])
  // The main post's writer is below the list, from the same thread.
  await expect(page.locator('caribou-writer')).toContainText('Alice Example')
})

for (const theme of ['dark', 'light'] as const) {
  test(`a choice dims the others and their text stays readable (${theme})`, async ({ page, context }) => {
    await page.addInitScript((t) => localStorage.setItem('caribou.prefs.guest', JSON.stringify({ theme: t })), theme)
    await open(page, context, 'talk')
    await page.evaluate((t) => { document.documentElement.dataset.theme = t }, theme)
    const before = await rows(page).evaluateAll((all) => all.map((li) => li.getBoundingClientRect().top))
    await person(page, 'Alice Example').click()
    await expect(person(page, 'Alice Example')).toHaveAttribute('aria-pressed', 'true')
    await expect(rows(page).nth(1)).toHaveAttribute('data-part', 'other')
    await expect(rows(page).nth(2)).toHaveAttribute('data-part', 'chosen')
    await expect(side(page).getByRole('status')).toHaveText('Showing 2 posts by Alice Example. The other posts are dimmed.')
    const color = (n: number) => rows(page).nth(n).locator('.status-content').evaluate((el) => getComputedStyle(el).color)
    expect(await color(1)).not.toBe(await color(2))
    expect(await leastContrast(page)).toBeGreaterThanOrEqual(4.5)
    // Nothing moved.
    expect(await rows(page).evaluateAll((all) => all.map((li) => li.getBoundingClientRect().top))).toEqual(before)
    await page.keyboard.press('Escape')
    await expect(rows(page).nth(1)).not.toHaveAttribute('data-part')
    await expect(person(page, 'Alice Example')).toBeFocused()
  })
}

test('works with the keyboard; Escape in the search box is not for the list', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Safari tabs to buttons only with a system setting')
  await open(page, context, 'talk')
  await person(page, 'Bob Example').focus()
  await page.keyboard.press('Space')
  await expect(person(page, 'Bob Example')).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('searchbox').first().focus()
  await page.keyboard.press('Escape')
  await expect(person(page, 'Bob Example')).toHaveAttribute('aria-pressed', 'true')
  await person(page, 'Bob Example').focus()
  await page.keyboard.press('Enter')
  await expect(person(page, 'Bob Example')).toHaveAttribute('aria-pressed', 'false')
})

test('a thread from another server says that replies can be missing', async ({ page, context }) => {
  await open(page, context, 'talk-far')
  await expect(side(page)).toContainText('This conversation started on far.example.com. example.social may not have every reply.')
})

test('many people: eight first, the rest on request, and the list stays in reach', async ({ page, context }) => {
  await open(page, context, 'talk-many')
  await expect(side(page).getByRole('listitem')).toHaveCount(8)
  await side(page).getByRole('button', { name: 'Show all 25 people' }).click()
  await expect(side(page).getByRole('listitem')).toHaveCount(25)
  await expect(side(page).getByRole('listitem').nth(8).getByRole('button')).toBeFocused()
  await rows(page).last().scrollIntoViewIfNeeded()
  await expect(side(page).getByRole('heading', { name: 'In this conversation' })).toBeInViewport()
})

test('largest text at 1024px: the list does not overflow', async ({ page, context }) => {
  await page.addInitScript(() => { document.documentElement.style.fontSize = '25px' })
  await open(page, context, 'talk', 1024)
  await expect(side(page).getByRole('listitem')).toHaveCount(3)
  expect(await side(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})

test('a phone has no side bar, so no list', async ({ page, context }) => {
  await open(page, context, 'talk', 390)
  await expect(rows(page)).toHaveCount(4)
  await expect(side(page).getByRole('heading')).toBeHidden()
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })
  test('the server paints the list, and offers no choice that cannot work', async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await withInstance(context)
    await page.goto(`${base}/@alice/talk`)
    await expect(side(page).getByRole('listitem')).toHaveCount(3)
    await expect(side(page).getByText('Choose a person')).toBeHidden()
    for (const b of await side(page).getByRole('button').all()) await expect(b).toBeDisabled()
  })
})

test('under a long list of people, a choice brings the writer into view and moves nothing in the thread', async ({ page, context }) => {
  await open(page, context, 'talk-many')
  await expect(person(page, 'Alice Example')).toBeEnabled()
  const row = page.locator('caribou-thread caribou-status-card').nth(2)
  const top = () => row.evaluate((el) => el.getBoundingClientRect().top)
  await page.keyboard.press('j')
  await page.keyboard.press('j')
  await page.keyboard.press('j')
  const before = await top()
  await expect(page.locator('caribou-writer')).toContainText('Person 1')
  await expect(page.locator('caribou-writer').getByRole('heading', { name: 'The writer' })).toBeInViewport()
  expect(await top()).toBe(before)
})
