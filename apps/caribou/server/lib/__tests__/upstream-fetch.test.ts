// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as Guard from '../ssrf-guard.js'
import type { TransportRequest, TransportResponse } from '../ssrf-guard.js'

// The rules are in apps/caribou/README.md, "Requests to other servers".

const lookup = vi.fn<Guard.LookupFn>()
const transport = vi.fn<Guard.Transport>()
vi.mock('../ssrf-guard.js', async (original) => ({
  ...(await original<typeof Guard>()),
  resolveAddresses: (host: string, signal: AbortSignal) => lookup(host, signal),
  httpsTransport: (req: TransportRequest) => transport(req),
}))

const { fetchFixedHost, fetchUpstream, normalizeHost, MAX_UPSTREAM_BYTES, PAGE_TIMEOUT_MS, SIGNIN_TIMEOUT_MS, parseJson } =
  await import('../upstream-fetch.js')
const { cachedFetch, UpstreamError } = await import('../upstream-cache.js')
const { registerMastodonApp, startSignin, InvalidServer } = await import('../signin-start.js')
const { exchangeCodeForToken, verifyCredentialsFetch } = await import('../signin-callback.js')

const PUBLIC = [{ address: '93.184.215.14', family: 4 }]
const PRIVATE = [{ address: '10.0.0.5', family: 4 }]
const answer = (body: unknown, over: Partial<TransportResponse> = {}): TransportResponse =>
  ({ status: 200, location: undefined, body: JSON.stringify(body), ...over })

beforeEach(() => {
  lookup.mockReset().mockResolvedValue(PUBLIC)
  transport.mockReset().mockResolvedValue(answer({ ok: true }))
})
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('normalizeHost', () => {
  it.each([
    ['fosstodon.org', 'fosstodon.org'],
    [' Fosstodon.ORG ', 'fosstodon.org'],
    ['fosstodon.org.', 'fosstodon.org'],
    ['münchen.social', 'xn--mnchen-3ya.social'],
    ['XN--mnchen-3ya.social', 'xn--mnchen-3ya.social'],
  ])('%s is %s', (raw, host) => { expect(normalizeHost(raw)).toBe(host) })

  it.each([
    '', '.', 'localhost', '127.0.0.1', '１２７.0.0.1', '2130706433', '0x7f.1', '[::1]', '::1', 'db', 'db.internal',
    'example.social:8443', 'user@example.social', 'example.social/x', 'example.social\\x', 'example.social?x',
    'example.social#x', 'example.social%2fx', 'a b.social', 'a.social\r\nx', 'example.social..', 'nas.local',
  ])('refuses %j', (raw) => { expect(normalizeHost(raw)).toBeNull() })
})

// Every way the server reaches a host that a visitor can name.
const PATHS: Array<[string, (host: string) => Promise<unknown>]> = [
  ['page data', (h) => cachedFetch(`https://${h}/api/v1/timelines/public`, 1)],
  ['app registration', (h) => registerMastodonApp({ server: h, redirectUri: 'https://c.example.com/cb' })],
  ['token exchange', (h) => exchangeCodeForToken({ server: h, code: 'CODE', clientId: 'ID', clientSecret: 'SECRET', redirectUri: 'https://c.example.com/cb' })],
  ['credentials check', (h) => verifyCredentialsFetch({ server: h, token: 'TOKEN' })],
]

describe.each(PATHS)('%s', (name, call) => {
  let n = 0
  const host = () => `${name.replace(/ /g, '-')}-${++n}.example.com`

  it('connects to the vetted address', async () => {
    const h = host()
    await call(h)
    expect(transport).toHaveBeenCalledTimes(1)
    expect(transport.mock.calls[0]![0]).toMatchObject({ ip: '93.184.215.14', port: 443, host: h })
  })

  it('never connects when the host has a special address', async () => {
    lookup.mockResolvedValue(PRIVATE)
    await expect(call(host())).rejects.toThrow()
    expect(transport).not.toHaveBeenCalled()
  })

  it.each(['127.0.0.1', '127.0.0.1:8443', 'localhost', 'db.internal', '[::1]'])('never looks %s up', async (h) => {
    await expect(call(h)).rejects.toThrow()
    expect(lookup).not.toHaveBeenCalled()
    expect(transport).not.toHaveBeenCalled()
  })

  it.each(['http://127.0.0.1/', 'https://127.0.0.1/', 'http://other.example.com/', 'https://db.internal/'])(
    'does not follow a redirect to %s', async (location) => {
      transport.mockResolvedValue({ status: 302, location, body: '' })
      await expect(call(host())).rejects.toThrow()
      expect(transport).toHaveBeenCalledTimes(1)
    })

  it('passes a deadline and a body cap', async () => {
    await call(host())
    const req = transport.mock.calls[0]![0]
    expect(req.signal).toBeInstanceOf(AbortSignal)
    expect(req.maxBytes).toBe(MAX_UPSTREAM_BYTES)
  })

  it('puts nothing of a broken answer into its error', async () => {
    transport.mockResolvedValue({ status: 200, location: undefined, body: 'PRIVATE-TEXT' })
    const err = await call(host()).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(Error)
    expect(String(err)).not.toContain('PRIVATE')
  })
})

describe('redirects', () => {
  it('page data follows one to another public server', async () => {
    transport.mockImplementation(async (req) => req.host === 'apex.example.com'
      ? { status: 301, location: `https://social.example.com${req.path}`, body: '' }
      : answer({ from: req.host }))
    expect(await cachedFetch('https://apex.example.com/api/v1/x', 1)).toEqual({ from: 'social.example.com' })
  })

  // A body or a credential goes to the host it was meant for, or nowhere.
  it.each(PATHS.slice(1))('%s follows none, not even to a public server', async (_, call) => {
    for (const status of [301, 302, 303, 307, 308]) {
      transport.mockReset().mockResolvedValue({ status, location: 'https://other.example.com/x', body: '' })
      await expect(call('mine.example.com')).rejects.toThrow()
      expect(transport.mock.calls.map(([r]) => r.host)).toEqual(['mine.example.com'])
    }
  })
})

describe('the sign-in requests', () => {
  it('post a form', async () => {
    await PATHS[2]![1]('one.example.com')
    const req = transport.mock.calls[0]![0]
    expect(req).toMatchObject({ method: 'POST', path: '/oauth/token' })
    expect(req.headers!['content-type']).toBe('application/x-www-form-urlencoded;charset=UTF-8')
    expect(req.headers!['content-length']).toBe(String(Buffer.byteLength(req.body!)))
    expect(new URLSearchParams(req.body).get('client_secret')).toBe('SECRET')
  })

  it('send the token as a bearer header', async () => {
    await verifyCredentialsFetch({ server: 'one.example.com', token: 'TOKEN' })
    const req = transport.mock.calls[0]![0]
    expect(req.headers).toMatchObject({ authorization: 'Bearer TOKEN' })
    expect(req.body).toBeUndefined()
  })
})

describe('time limits', () => {
  it('ends a request that never answers', async () => {
    transport.mockImplementation((req) => new Promise((_, reject) => {
      req.signal.addEventListener('abort', () => reject(req.signal.reason as Error))
    }))
    await expect(fetchUpstream('https://slow.example.com/', { timeoutMs: 30 })).rejects.toThrow(/timeout/i)
  })

  it('ends a DNS lookup that never answers', async () => {
    lookup.mockImplementation((_, signal) => new Promise((_res, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason as Error))
    }))
    await expect(fetchUpstream('https://slow.example.com/', { timeoutMs: 30 })).rejects.toThrow(/timeout/i)
    expect(transport).not.toHaveBeenCalled()
  })

  it('page data gets 5 s and sign-in 10 s', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    await cachedFetch('https://t1.example.com/a', 1)
    await registerMastodonApp({ server: 't1.example.com', redirectUri: 'x' })
    expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([PAGE_TIMEOUT_MS, SIGNIN_TIMEOUT_MS])
    expect([PAGE_TIMEOUT_MS, SIGNIN_TIMEOUT_MS]).toEqual([5_000, 10_000])
    timeout.mockRestore()
  })
})

// The AppView: the operator sets its address, so there is no address check.
describe('fetchFixedHost', () => {
  it('takes a redirect as an error, and has a deadline', async () => {
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{"a":1}'))
    vi.stubGlobal('fetch', fetchSpy)
    expect(await cachedFetch('http://127.0.0.1:9/xrpc/a', 1, { fixedHost: true })).toEqual({ a: 1 })
    expect(fetchSpy.mock.calls[0]![1]).toMatchObject({ redirect: 'error', signal: expect.any(AbortSignal) })
    expect(transport).not.toHaveBeenCalled()
  })

  it('fails on a body over the cap', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(Buffer.alloc(MAX_UPSTREAM_BYTES + 1, 'a'))))
    await expect(fetchFixedHost('http://127.0.0.1:9/')).rejects.toThrow(/bytes/)
  })

  it('keeps the status and Retry-After of an error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 429, headers: { 'retry-after': '7' } })))
    const err = await cachedFetch('http://127.0.0.1:9/xrpc/b', 1, { fixedHost: true }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(UpstreamError)
    expect(err).toMatchObject({ status: 429, retryAfter: '7' })
  })
})

describe('startSignin with a server name that cannot be one', () => {
  it.each(['127.0.0.1', 'localhost:8443', 'example.social/x', 'db.internal', ''])('%j: no request, nothing stored', async (server) => {
    const storage = { getItem: vi.fn(async () => null), setItem: vi.fn(async () => {}), removeItem: vi.fn(async () => {}) }
    const registerApp = vi.fn()
    await expect(startSignin({ server, origin: 'https://c.example.com' }, { storage, registerApp } as never))
      .rejects.toBeInstanceOf(InvalidServer)
    expect(registerApp).not.toHaveBeenCalled()
    expect(storage.getItem).not.toHaveBeenCalled()
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it.each([['münchen.social', 'xn--mnchen-3ya.social'], ['https://Fosstodon.org/', 'fosstodon.org'], ['fosstodon.org.', 'fosstodon.org']])(
    '%s signs in to %s', async (server, host) => {
      const storage = { getItem: async () => null, setItem: async () => {}, removeItem: async () => {}, getKeys: async () => [] }
      const registerApp = vi.fn(async () => ({ client_id: 'C', client_secret: 'S', vapid_key: '' }))
      const { authorizeUrl } = await startSignin({ server, origin: 'https://c.example.com' }, { storage, registerApp, checkApp: async () => 'known' })
      expect(registerApp).toHaveBeenCalledWith(expect.objectContaining({ server: host }))
      expect(new URL(authorizeUrl).host).toBe(host)
    })
})

describe('parseJson', () => {
  it('skips one byte order mark at the start, and no more', () => {
    expect(parseJson('\uFEFF{"a":1}')).toEqual({ a: 1 })
    expect(() => parseJson('\uFEFF\uFEFF{"a":1}')).toThrow('the answer is not JSON')
  })
})
