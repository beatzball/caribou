// @vitest-environment node
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, createRouter, toNodeListener } from 'nitro/h3'
import type * as Guard from '../../server/lib/ssrf-guard.js'
import { appKey, keptAppKey } from '../../server/lib/storage.js'
import { readSignoutAll, signoutAll } from '../../server/lib/signout-all.js'

// "Sign out on all devices" (#365), the server's part, against a fake
// Mastodon that ends a token only for the app that issued it.

vi.mock('../../server/lib/ssrf-guard.js', async (original) => {
  const { guardOverFetch } = await import('./_guard-over-fetch.js')
  return guardOverFetch(await original<typeof Guard>())
})
const store = new Map<string, unknown>()
const storage = {
  getItem: async <T = unknown>(k: string) => (store.get(k) ?? null) as T | null,
  getKeys: async (prefix = '') => [...store.keys()].filter((k) => k.startsWith(prefix)),
}
vi.mock('../../server/lib/storage.js', async (original) => ({
  ...(await original<object>()), getStorage: () => storage,
}))

const HOST = 'one.example.com'
const ORIGIN = 'https://app.example.com'
const TOKEN = 'TOKEN-secret'
const app = (id: string, at = 1) => ({ client_id: id, client_secret: `${id}-secret`, vapid_key: '', registered_at: at })

const realFetch = globalThis.fetch
let alive: Set<string>
let asked: string[]
let ids: (string | null)[]
let answer: (url: URL) => Response | Promise<Response> | undefined
let warned: string[]

beforeEach(() => {
  store.clear()
  store.set(appKey(HOST, ORIGIN), app('NEW'))
  store.set(keptAppKey(HOST, 'OLD'), app('OLD'))
  alive = new Set([TOKEN])
  asked = []
  ids = []
  warned = []
  answer = () => undefined
  vi.spyOn(console, 'warn').mockImplementation((...a) => { warned.push(a.join(' ')) })
  vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
    const url = new URL(input)
    if (url.hostname === '127.0.0.1') return realFetch(input, init)
    asked.push(`${init.method ?? 'GET'} ${input}`)
    if (url.pathname === '/oauth/revoke') ids.push(new URLSearchParams(init.body as string).get('client_id'))
    const special = answer(url)
    if (special) return special
    if (url.pathname === '/oauth/revoke') {
      const form = new URLSearchParams(init.body as string)
      const known = alive.has(form.get('token')!)
      // OLD issued the token.
      if (known && (form.get('client_id') !== 'OLD' || form.get('client_secret') !== 'OLD-secret')) {
        return Response.json({ error: 'unauthorized_client' }, { status: 403 })
      }
      alive.delete(form.get('token')!)
      return Response.json({})
    }
    const token = (init.headers as Record<string, string>).authorization?.replace('Bearer ', '')
    return alive.has(token!) ? Response.json({ id: '1' }) : Response.json({ error: 'revoked' }, { status: 401 })
  })
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

const run = (over: object = {}) => signoutAll({ server: HOST, token: TOKEN, clientId: 'OLD', ...over }, ORIGIN, { storage })
const REVOKE = `POST https://${HOST}/oauth/revoke`
const VERIFY = `GET https://${HOST}/api/v1/accounts/verify_credentials`

describe('signoutAll', () => {
  it('revokes with the registration that issued the token, then checks that it is dead', async () => {
    expect(await run()).toBe('done')
    expect(asked).toEqual([REVOKE, VERIFY])
    expect(alive.size).toBe(0)
  })

  it('a second call, as from another tab, is done too', async () => {
    await run()
    expect(await run()).toBe('done')
  })

  it('an older sign-in tries the current registration, then the kept ones', async () => {
    expect(await run({ clientId: undefined })).toBe('done')
    expect(asked).toEqual([REVOKE, REVOKE, VERIFY])
  })

  it('it tries at most 6, the newest first, each once, and only of that server', async () => {
    store.set(keptAppKey(HOST, 'NEW'), app('NEW'))
    for (let i = 2; i < 9; i++) store.set(keptAppKey(HOST, `K${i}`), app(`K${i}`, i))
    store.set(keptAppKey(HOST, 'bad'), 'damaged')
    store.set(keptAppKey('two.example.com', 'OTHER'), app('OTHER', 99))
    expect(await run({ clientId: undefined })).toBe('refused')
    expect(ids).toEqual(['NEW', 'K8', 'K7', 'K6', 'K5', 'K4'])
    expect(asked).toEqual(Array(6).fill(REVOKE))
    expect(alive.has(TOKEN)).toBe(true)
  })

  it('it stops when the server does not answer', async () => {
    answer = () => new Response('', { status: 503 })
    expect(await run({ clientId: undefined })).toBe('failed')
    expect(asked).toEqual([REVOKE])
  })

  it('a registration that is not stored, or is of another server, sends nothing', async () => {
    expect(await run({ clientId: 'GONE' })).toBe('refused')
    expect(await run({ server: 'two.example.com' })).toBe('refused')
    expect(asked).toEqual([])
  })

  it('a 200 for a token that still works is not a sign-out', async () => {
    answer = (url) => url.pathname === '/oauth/revoke' ? Response.json({}) : undefined
    expect(await run()).toBe('refused')
  })

  it.each([500, 503, 429])('a %i is a failure that a retry can fix', async (status) => {
    answer = () => new Response('', { status })
    expect(await run()).toBe('failed')
    expect(asked).toEqual([REVOKE])
  })

  it('no answer to the revoke, or to the check, is a failure', async () => {
    answer = () => Promise.reject(new Error('socket closed'))
    expect(await run()).toBe('failed')
    answer = (url) => url.pathname === '/oauth/revoke' ? undefined : new Response('', { status: 502 })
    expect(await run()).toBe('failed')
  })

  it('follows no redirect: the token goes to its own server only', async () => {
    answer = () => new Response(null, { status: 307, headers: { location: 'https://evil.example.com/' } })
    expect(await run()).toBe('failed')
    expect(asked).toEqual([REVOKE])
  })

  it('the log has no token and no secret', async () => {
    answer = () => Promise.reject(Object.assign(new Error(`bad request ${TOKEN} OLD-secret`), { code: 'ECONNRESET' }))
    await run()
    expect(warned[0]).toMatch(/ECONNRESET$/)
    answer = () => new Response('', { status: 403 })
    await run()
    expect(warned).toHaveLength(2)
    expect(warned.join()).not.toMatch(/secret/)
  })
})

describe('readSignoutAll', () => {
  it.each([
    null, 'x', {}, { server: HOST }, { server: '127.0.0.1', token: 'T' }, { server: `${HOST}/x`, token: 'T' },
    { server: HOST, token: '' }, { server: HOST, token: 'a\r\nb' }, { server: HOST, token: 1 },
    { server: HOST, token: 'T', clientId: 5 }, { server: HOST, token: 'T', clientId: '' },
  ])('refuses %j', (body) => { expect(readSignoutAll(body)).toBeNull() })

  it('gives the server name in one spelling', () => {
    expect(readSignoutAll({ server: 'One.Example.com', token: 'T' })).toEqual({ server: HOST, token: 'T' })
  })
})

describe('POST /api/signout-all', () => {
  let server: Server
  let url: string
  beforeAll(async () => {
    process.env.PUBLIC_BASE_URL = ORIGIN
    const { default: route } = await import('../../server/routes/api/signout-all.post.js')
    server = createServer(toNodeListener(createApp().use(createRouter().post('/api/signout-all', route))))
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/signout-all`
  })
  afterAll(async () => {
    delete process.env.PUBLIC_BASE_URL
    await new Promise<void>((r) => server.close(() => r()))
  })

  const post = (ip: string, headers: Record<string, string> = { origin: ORIGIN }, body: unknown = { server: HOST, token: TOKEN, clientId: 'OLD' }) =>
    realFetch(url, {
      method: 'POST', body: JSON.stringify(body),
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...headers },
    })

  it('answers the outcome and nothing else', async () => {
    const res = await post('1.1.1.1')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toEqual({ outcome: 'done' })
  })

  it('refuses a cross-site request and a bad body, without the token in the answer', async () => {
    expect((await post('1.1.1.2', { origin: 'https://evil.example.com' })).status).toBe(403)
    expect((await post('1.1.1.2', {})).status).toBe(403)
    const bad = await post('1.1.1.2', undefined, { server: 'localhost', token: TOKEN })
    expect(bad.status).toBe(400)
    expect(await bad.text()).not.toContain(TOKEN)
    expect(asked).toEqual([])
  })

  it('limits one address to 10 calls a minute', async () => {
    const codes: number[] = []
    for (let i = 0; i < 11; i++) codes.push((await post('1.1.1.3')).status)
    expect(codes).toEqual([...Array<number>(10).fill(200), 429])
    expect((await post('1.1.1.4')).status).toBe(200)
  })
})
