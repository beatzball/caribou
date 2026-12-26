import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test } from '@playwright/test'

// A server of its own that counts, and a stand-in for Umami.
test.describe.configure({ mode: 'serial' })

const got: Array<{ payload: Record<string, unknown> }> = []
let umami: Server
let app: ChildProcess
let base = ''
let dir = ''

const listen = (server: Server) => new Promise<number>((done) => {
  server.listen(0, '127.0.0.1', () => done((server.address() as AddressInfo).port))
})

test.beforeAll(async () => {
  umami = createServer((req, res) => {
    let body = ''
    req.on('data', (d) => { body += d }).on('end', () => { got.push(JSON.parse(body)); res.end('{}') })
  })
  const umamiPort = await listen(umami)
  const probe = createServer()
  const port = await listen(probe)
  await new Promise((done) => probe.close(done))
  dir = mkdtempSync(join(tmpdir(), 'caribou-visits-'))
  base = `http://localhost:${port}`
  app = spawn(process.execPath, [resolve(import.meta.dirname, '../../dist/server/server/index.mjs')], {
    env: {
      ...process.env, PORT: String(port), STORAGE_DIR: dir, PUBLIC_BASE_URL: base,
      UMAMI_URL: `http://127.0.0.1:${umamiPort}`, UMAMI_WEBSITE_ID: '00000000-0000-4000-8000-000000000001',
    },
    stdio: 'ignore',
  })
  await expect.poll(async () => fetch(`${base}/api/health`).then((r) => r.ok, () => false), { timeout: 20_000 }).toBe(true)
})

test.afterAll(async () => {
  app?.kill()
  await new Promise((done) => umami.close(done))
  rmSync(dir, { recursive: true, force: true })
})

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; alice) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.1.2 Safari/537.36'
const HEADERS = { 'sec-fetch-site': 'same-origin', 'x-forwarded-for': '203.0.113.77', 'user-agent': UA }

test('Umami gets the kind of page, a short address and known words only', async ({ request }) => {
  got.length = 0
  const send = (data: unknown, more: Record<string, string> = {}) =>
    request.post(`${base}/api/visit`, { data, headers: { ...HEADERS, ...more } }).then((r) => r.status())
  expect(await send({ page: 'profile' }, { dnt: '1' })).toBe(204)
  expect(await send({ page: 'profile' }, { 'sec-gpc': '1' })).toBe(204)
  expect(await send({ page: '/@alice' })).toBe(400)
  expect(await send({ page: 'profile', pad: 'x'.repeat(300) })).toBe(413)
  expect(await send({ page: 'profile' }, { 'sec-fetch-site': 'cross-site' })).toBe(403)
  expect(await send({ page: 'profile', from: 'bluesky' })).toBe(204)
  await expect.poll(() => got.length).toBe(1)
  expect(got[0]!.payload).toMatchObject({ url: '/profile', referrer: 'https://bluesky', ip: '203.0.113.0' })
  expect(JSON.stringify(got)).not.toMatch(/alice|113\.77/)
})

test('the privacy page explains the counts, and its switch follows an earlier "off"', async ({ page, request }) => {
  const html = await (await request.get(`${base}/privacy`)).text()
  expect(html).toContain('How Caribou counts visits')
  // Without JavaScript the switch can do nothing, so it cannot be used.
  expect(html).toMatch(/<input[^>]*type="checkbox"[^>]*disabled/)
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'doNotTrack', { get: () => null, configurable: true })
    localStorage.setItem('caribou.visits', 'off')
  })
  const problems: string[] = []
  page.on('console', (m) => { if (/hydrat/i.test(m.text())) problems.push(m.text()) })
  await page.goto(`${base}/privacy`)
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  const box = page.getByRole('checkbox', { name: 'Count my visits on this device' })
  await expect(box).toHaveCount(1)
  await expect(box).toBeEnabled()
  await expect(box).not.toBeChecked()
  await box.check()
  expect(await page.evaluate(() => localStorage.getItem('caribou.visits'))).toBe('ok')
  expect(problems).toEqual([])
})
