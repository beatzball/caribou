import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type BrowserContext, type Page } from './_fixtures.js'
import { livePage, serverPageReport, watchServerPage } from './_server-page.js'

// Page data is JSON inside a script element of the server's HTML. Text in it
// that looks like markup must stay data: the page paints, hydrates and reads
// back the same text. Like quotes-ssr.spec.ts, this spec starts its own
// server from the build with `fixtures/upstream-stub.mjs`.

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
  storage = mkdtempSync(join(tmpdir(), 'caribou-page-data-ssr-'))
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

const NAME = 'Bob <!--<script> & </script>'

test('text that looks like markup stays data in the server page', async ({ page, context }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await withInstance(context)
  await watchServerPage(page, 'article[data-variant]')
  // Read the data before the app takes the element out.
  await page.addInitScript(() => {
    document.addEventListener('readystatechange', () => {
      if (document.readyState !== 'interactive') return
      const text = document.getElementById('__litro_data__')?.textContent ?? 'null'
      ;(window as unknown as { __pageData: unknown }).__pageData = JSON.parse(text)
    })
  })
  await page.goto(`${base}/@bob/markup-name`)
  await settled(page)
  expect(await serverPageReport(page)).toEqual({ sent: 1, atSettle: 1, sameNodes: true, deferred: [] })
  const read = await page.evaluate(() =>
    (window as unknown as { __pageData: { focused: { account: { displayName: string } } } }).__pageData.focused.account.displayName)
  expect(read).toBe(NAME)
  await expect(livePage(page).locator('caribou-status-card a.author')).toContainText(NAME)
  await expect(livePage(page).locator('caribou-status-card .status-content')).toContainText('post markup-name')
  expect(errors).toEqual([])
})

test('the head has the post\'s preview, and its canonical link goes when the reader leaves', async ({ page, context }) => {
  await withInstance(context)
  await page.goto(`${base}/@bob@example.social/markup-name`)
  await settled(page)
  const meta = (name: string) => page.locator(`meta[property="og:${name}"]`)
  await expect(meta('title')).toHaveAttribute('content', `Thread by ${NAME}`)
  await expect(meta('description')).toHaveAttribute('content', 'post markup-name')
  const canonical = page.locator('link[rel="canonical"]')
  await expect(canonical).toHaveCount(1)
  await expect(canonical).toHaveAttribute('href', `${base}/@bob@example.social/markup-name`)
  await page.locator('a[href="/about"]').first().click()
  await page.waitForURL('**/about')
  await expect(page).toHaveTitle('About · Caribou')
  await expect(canonical).toHaveCount(0)
})

test('quiet hours are in the server page, without JavaScript too, and hydrate in place', async ({ page, context, browser }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await withInstance(context)
  await watchServerPage(page, 'li')
  await page.goto(`${base}/public`)
  await settled(page)
  const report = await serverPageReport(page)
  expect(report).toMatchObject({ sameNodes: true, deferred: [] })
  await expect(livePage(page).locator('caribou-timeline li')).toHaveText([/post after-quiet/, 'No posts here for 4 hours 7 minutes', /post before-quiet/])
  expect(errors).toEqual([])
  const noJs = await browser.newContext({ javaScriptEnabled: false })
  await withInstance(noJs)
  const plain = await noJs.newPage()
  await plain.goto(`${base}/public`)
  await expect(plain.getByText('No posts here for 4 hours 7 minutes')).toBeVisible()
  await noJs.close()
})
