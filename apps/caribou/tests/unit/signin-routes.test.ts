// @vitest-environment node
import { createHash } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, createRouter, toNodeListener } from 'nitro/h3'
import type { CompleteSigninResult } from '../../server/lib/signin-callback.js'
import { jsonForScript } from '../../server/lib/signin-complete-page.js'
import { THEME_SCRIPT } from '../../server/lib/theme-head.js'
import { TEXT_SIZE_SCRIPT } from '../../server/lib/text-size-head.js'
import { ACCENT_SCRIPT } from '../../server/lib/accent-head.js'

// The sign-in routes as a browser meets them: real h3, real cookies and
// headers. The token exchange is a request to the user's server, so the
// callback's `completeSignin` and the start's `startSignin` are stand-ins.

const complete = vi.fn<() => Promise<CompleteSigninResult>>()
const start = vi.fn(async () => ({ authorizeUrl: 'https://one.example/oauth/authorize?x=1', nonce: 'NONCE' }))

const { InvalidServer } = vi.hoisted(() => ({ InvalidServer: class extends Error {} }))
vi.mock('../../server/lib/signin-callback.js', () => ({
  completeSignin: (...args: unknown[]) => (complete as (...a: unknown[]) => unknown)(...args),
  exchangeCodeForToken: vi.fn(),
  verifyCredentialsFetch: vi.fn(),
}))
vi.mock('../../server/lib/signin-start.js', () => ({
  startSignin: (...args: unknown[]) => (start as (...a: unknown[]) => unknown)(...args),
  registerMastodonApp: vi.fn(),
  checkMastodonApp: vi.fn(),
  InvalidServer,
}))
const check = vi.fn(async (name: string) => (name === 'home.zz' ? { mastodon: true, bluesky: false } : null))
vi.mock('../../server/lib/signin-check.js', async (original) => ({
  ...(await original<object>()),
  checkSigninName: (name: string) => check(name),
}))
vi.mock('../../server/lib/storage.js', async (original) => ({
  ...(await original<object>()),
  getStorage: () => ({}),
}))

let server: Server
let base: string

beforeAll(async () => {
  const { default: callback } = await import('../../server/routes/api/signin/callback.get.js')
  const { default: startRoute } = await import('../../server/routes/api/signin/start.post.js')
  const { default: checkRoute } = await import('../../server/routes/api/signin/check.post.js')
  const { default: done } = await import('../../server/routes/signin/done.get.js')
  const router = createRouter()
    .get('/api/signin/callback', callback)
    .post('/api/signin/start', startRoute)
    .post('/api/signin/check', checkRoute)
    .get('/signin/done', done)
  const app = createApp().use(router)
  server = createServer(toNodeListener(app))
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(() => new Promise<void>((r) => server.close(() => r())))
beforeEach(() => { complete.mockReset(); start.mockClear() })
afterEach(() => { delete process.env.PUBLIC_BASE_URL })

const SESSION = { token: 'TOK</script><b>', server: 'two.example', userKey: 'bob@two.example', vapidKey: 'VK', clientId: 'CID' }

const callback = (cookie = 'caribou.signin=NONCE') =>
  fetch(`${base}/api/signin/callback?code=C&state=S`, { headers: { cookie }, redirect: 'manual' })

function sessionJson(html: string): unknown {
  const m = html.match(/<script type="application\/json" id="session">([^<]*)<\/script>/)
  return m ? JSON.parse(m[1]!) : null
}

describe('GET /api/signin/callback', () => {
  it('on success answers 200 with the completion page holding the session', async () => {
    complete.mockResolvedValue({ kind: 'ok', server: 'two.example', session: SESSION })
    const res = await callback()
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toMatch(/^text\/html/)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('referrer-policy')).toBe('no-referrer')
    const html = await res.text()
    expect(sessionJson(html)).toEqual(SESSION)
    // The token's `</script>` cannot end the block early.
    expect(html).not.toContain('TOK</script>')
    expect(html).toContain("history.replaceState(null, '', '/')")
  })

  it.each([
    ['no prefs', null, '/feed'],
    ['default timeline local', '{"defaultTimeline":"local"}', '/local'],
    ['default timeline public', '{"defaultTimeline":"public"}', '/public'],
    ['unknown value', '{"defaultTimeline":"//evil.example"}', '/feed'],
    ['broken prefs', '{', '/feed'],
    ['prefs an array', '["local"]', '/feed'],
  ])('the page goes on to the default timeline: %s', async (_name, prefs, expected) => {
    complete.mockResolvedValue({ kind: 'ok', server: 'two.example', session: SESSION })
    const html = await (await callback()).text()
    const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!).find((s) => s !== THEME_SCRIPT && s !== TEXT_SIZE_SCRIPT && s !== ACCENT_SCRIPT)!
    const store = new Map<string, string>(prefs ? [[`caribou.prefs.${SESSION.userKey}`, prefs]] : [])
    const localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v) },
    }
    const json = html.match(/<script type="application\/json" id="session">([^<]*)<\/script>/)![1]!
    const document = { getElementById: () => ({ textContent: json, hidden: false }) }
    const location = { replace: vi.fn() }
    new Function('localStorage', 'document', 'location', 'history', script)(
      localStorage, document, location, { replaceState: () => {} })
    expect(location.replace).toHaveBeenCalledWith(expected)
    expect(store.get('caribou.activeUserKey')).toBe(JSON.stringify(SESSION.userKey))
  })

  // Session rule 1 (packages/state/README.md): each sign-in stores a new
  // generation and no `expired`, over whatever was stored under the key.
  it('each sign-in stores a new generation and clears expired', async () => {
    complete.mockResolvedValue({ kind: 'ok', server: 'two.example', session: SESSION })
    const html = await (await callback()).text()
    const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!).find((s) => s !== THEME_SCRIPT && s !== TEXT_SIZE_SCRIPT && s !== ACCENT_SCRIPT)!
    const json = html.match(/<script type="application\/json" id="session">([^<]*)<\/script>/)![1]!
    const old = { ...SESSION, generation: 'OLD', expired: true, account: null, createdAt: 1 }
    const store = new Map<string, string>([['caribou.users', JSON.stringify([[SESSION.userKey, old]])]])
    const localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v) },
    }
    const document = { getElementById: () => ({ textContent: json, hidden: false }) }
    const run = () => {
      new Function('localStorage', 'document', 'location', 'history', script)(
        localStorage, document, { replace: () => {} }, { replaceState: () => {} })
      const users = JSON.parse(store.get('caribou.users')!) as [string, Record<string, unknown>][]
      expect(users).toHaveLength(1)
      return users[0]![1]
    }
    const first = run()
    expect(first.generation).toMatch(/^[0-9a-f]{32}$/)
    expect(first).not.toHaveProperty('expired')
    const second = run()
    expect(second.generation).toMatch(/^[0-9a-f]{32}$/)
    expect(second.generation).not.toBe(first.generation)
  })

  it('on success sets the instance cookie and clears the sign-in cookie', async () => {
    complete.mockResolvedValue({ kind: 'ok', server: 'two.example', session: SESSION })
    const cookies = (await callback()).headers.getSetCookie()
    expect(cookies.find((c) => c.startsWith('caribou.instance='))).toMatch(/^caribou\.instance=two\.example;/)
    expect(cookies.find((c) => c.startsWith('caribou.signin='))).toMatch(/^caribou\.signin=; Max-Age=0; Path=\/api\/signin/)
  })

  it('passes the sign-in cookie to the check', async () => {
    complete.mockResolvedValue({ kind: 'error', location: '/?error=state_mismatch' })
    await callback('caribou.signin=MY-NONCE')
    expect(complete).toHaveBeenCalledWith(
      { code: 'C', state: 'S', error: undefined, nonce: 'MY-NONCE' }, expect.anything())
  })

  it('a HEAD does not use up the sign-in', async () => {
    const res = await fetch(`${base}/api/signin/callback?code=C&state=S`, {
      method: 'HEAD', headers: { cookie: 'caribou.signin=NONCE' }, redirect: 'manual',
    })
    expect(res.status).toBe(405)
    expect(res.headers.getSetCookie()).toEqual([])
    expect(complete).not.toHaveBeenCalled()
  })

  it('the CSP lets only the page\'s own script and style run', async () => {
    complete.mockResolvedValue({ kind: 'ok', server: 'two.example', session: SESSION })
    const res = await callback()
    const csp = res.headers.get('content-security-policy') ?? ''
    const html = await res.text()
    const inline = (tag: string) => [...html.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]!)
    const hash = (t: string) => `'sha256-${createHash('sha256').update(t).digest('base64')}'`
    expect(csp).toContain("default-src 'none'")
    // The theme, text size and accent scripts, then the page's own.
    const scripts = inline('script')
    expect(scripts).toHaveLength(4)
    expect(scripts[0]).toBe(THEME_SCRIPT)
    expect(scripts[1]).toBe(TEXT_SIZE_SCRIPT)
    expect(scripts[2]).toBe(ACCENT_SCRIPT)
    expect(csp).toContain(`script-src ${hash(scripts[3]!)} ${hash(scripts[0]!)} ${hash(scripts[1]!)} ${hash(scripts[2]!)}`)
    expect(csp).toContain(`style-src ${hash(inline('style')[0]!)}`)
  })

  it('on an error redirects, sets no instance cookie, and clears the sign-in cookie', async () => {
    complete.mockResolvedValue({ kind: 'error', location: '/?error=no_cookie' })
    const res = await callback('')
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/?error=no_cookie')
    const cookies = res.headers.getSetCookie()
    expect(cookies.some((c) => c.startsWith('caribou.instance='))).toBe(false)
    expect(cookies.find((c) => c.startsWith('caribou.signin='))).toMatch(/Max-Age=0/)
  })
})

describe('GET /signin/done', () => {
  it('takes nothing from the URL: its scripts are the theme, text size and accent, and it offers the way back', async () => {
    const res = await fetch(`${base}/signin/done`)
    expect(res.status).toBe(200)
    const html = await res.text()
    // The theme, text size and accent scripts read only the stored settings, never the URL.
    const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1])
    expect(scripts).toEqual([THEME_SCRIPT, TEXT_SIZE_SCRIPT, ACCENT_SCRIPT])
    expect(THEME_SCRIPT).not.toMatch(/location|hash|search/)
    expect(TEXT_SIZE_SCRIPT).not.toMatch(/location|hash|search/)
    expect(ACCENT_SCRIPT).not.toMatch(/location|hash|search/)
    expect(html).toContain('Something went wrong completing sign-in.')
    expect(html).toMatch(/<p id="fallback">/)
  })
})

describe('POST /api/signin/start', () => {
  const post = (headers: Record<string, string>, body = { server: 'one.example' }) =>
    fetch(`${base}/api/signin/start`, {
      method: 'POST', body: JSON.stringify(body),
      headers: { 'content-type': 'application/json', ...headers },
    })

  it('refuses a cross-site request with 403, before any work', async () => {
    const res = await post({ 'sec-fetch-site': 'cross-site' })
    expect(res.status).toBe(403)
    expect(res.headers.getSetCookie()).toEqual([])
    expect(start).not.toHaveBeenCalled()
  })

  it('refuses a request from another origin with 403', async () => {
    const res = await post({ origin: 'https://evil.example' })
    expect(res.status).toBe(403)
    expect(start).not.toHaveBeenCalled()
  })

  it('refuses a request with neither Sec-Fetch-Site nor Origin', async () => {
    expect((await post({})).status).toBe(403)
  })

  it('a name that cannot be a server is a 400 in plain words', async () => {
    start.mockRejectedValueOnce(new InvalidServer('x'))
    const res = await post({ 'sec-fetch-site': 'same-origin' })
    expect(res.status).toBe(400)
    expect(res.statusText).toBe('not a server name')
    expect(res.headers.getSetCookie()).toEqual([])
  })

  it('a server that fails is a 502 that does not say how; the log does', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    start.mockRejectedValueOnce(Object.assign(new Error('connect to PRIVATE-DETAIL'), { code: 'ECONNREFUSED' }))
    const res = await post({ 'sec-fetch-site': 'same-origin' })
    expect(res.status).toBe(502)
    expect(res.statusText).toBe('instance unreachable')
    expect(await res.text()).not.toContain('PRIVATE-DETAIL')
    expect(warn.mock.calls.flat().join()).toContain('ECONNREFUSED')
    warn.mockRestore()
  })

  it('limits each client IP, taken from the last X-Forwarded-For entry', async () => {
    const from = (xff: string) => post({ 'sec-fetch-site': 'same-origin', 'x-forwarded-for': xff })
    for (let i = 0; i < 30; i++) expect((await from(`1.2.3.${i}, 203.0.113.77`)).status).toBe(200)
    start.mockClear()
    const res = await from('9.9.9.9, 203.0.113.77')
    expect(res.status).toBe(429)
    expect(res.headers.getSetCookie()).toEqual([])
    expect(start).not.toHaveBeenCalled()
    expect((await from('203.0.113.77, 203.0.113.78')).status).toBe(200)
  })

  it('a same-origin request starts the sign-in and sets the cookie', async () => {
    const res = await post({ 'sec-fetch-site': 'same-origin' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ authorizeUrl: 'https://one.example/oauth/authorize?x=1' })
    expect(res.headers.getSetCookie()[0]).toMatch(/^caribou\.signin=NONCE;/)
  })
})

describe('POST /api/signin/check', () => {
  const post = (body: unknown, headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' }, path = 'check') =>
    fetch(`${base}/api/signin/${path}`, {
      method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers },
    })

  it('answers what the name is, uncached', async () => {
    const res = await post({ name: 'home.zz' })
    expect(await res.json()).toEqual({ mastodon: true, bluesky: false })
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('refuses another site, and a name that is none', async () => {
    check.mockClear()
    expect((await post({ name: 'home.zz' }, { 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    expect((await post({ name: 7 })).status).toBe(400)
    expect(check).not.toHaveBeenCalled()
    expect((await post({ name: 'x' })).status).toBe(400)
  })

  it('checks and starts share one limit', async () => {
    const headers = { 'sec-fetch-site': 'same-origin', 'x-forwarded-for': '203.0.113.90' }
    for (let i = 0; i < 15; i++) {
      expect((await post({ name: 'home.zz' }, headers)).status).toBe(200)
      expect((await post({ server: 'home.zz' }, headers, 'start')).status).toBe(200)
    }
    expect((await post({ name: 'home.zz' }, headers)).status).toBe(429)
    expect((await post({ server: 'home.zz' }, headers, 'start')).status).toBe(429)
  })
})

describe('jsonForScript', () => {
  it('escapes <, >, &, U+2028 and U+2029 and still parses back', () => {
    const value = { a: '</script><!-- & \u2028\u2029' }
    const text = jsonForScript(value)
    expect(text).not.toMatch(/[<>&\u2028\u2029]/)
    expect(JSON.parse(text)).toEqual(value)
  })
})
