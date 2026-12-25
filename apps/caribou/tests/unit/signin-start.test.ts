import { describe, expect, it, vi } from 'vitest'
import { startSignin, type AppCheck, type StartSigninDeps } from '../../server/lib/signin-start.js'
import { hashNonce, nonceMatches } from '../../server/lib/signin-binding.js'
import { appKey, keptAppKey } from '../../server/lib/storage.js'

function mem(): Pick<StartSigninDeps, 'storage'> {
  const store = new Map<string, unknown>()
  return {
    storage: {
      getItem: async <T = unknown>(k: string) => (store.get(k) ?? null) as T | null,
      setItem: async (k, v) => { store.set(k, v) },
      removeItem: async (k) => { store.delete(k) },
      getKeys: async (prefix = '') => [...store.keys()].filter((k) => k.startsWith(prefix)),
    },
  }
}

function deps(overrides: Partial<StartSigninDeps> = {}): StartSigninDeps {
  return {
    ...mem(),
    registerApp: vi.fn(async () => ({
      client_id: 'CID', client_secret: 'SECRET', vapid_key: 'VK',
    })),
    checkApp: vi.fn(async () => 'known' as const),
    generateState: () => 'STATE-TOKEN',
    generateNonce: () => 'NONCE',
    now: () => 1_700_000_000_000,
    ...overrides,
  } as StartSigninDeps
}

describe('startSignin', () => {
  it('registers a new app and returns an authorize URL', async () => {
    const d = deps()
    const res = await startSignin({ server: 'fosstodon.org', origin: 'https://caribou.quest' }, d)
    expect(res.authorizeUrl).toMatch(/^https:\/\/fosstodon\.org\/oauth\/authorize\?/)
    expect(res.authorizeUrl).toContain('client_id=CID')
    expect(res.authorizeUrl).toContain('state=STATE-TOKEN')
    expect(d.registerApp).toHaveBeenCalledWith({
      server: 'fosstodon.org',
      redirectUri: 'https://caribou.quest/api/signin/callback',
    })
  })

  it('reuses a cached app entry within TTL', async () => {
    const d = deps()
    const first = await startSignin({ server: 's.example.com', origin: 'https://c' }, d)
    const second = await startSignin({ server: 's.example.com', origin: 'https://c' }, d)
    expect(d.registerApp).toHaveBeenCalledTimes(1)
    expect(second.authorizeUrl).toContain('client_id=CID')
    expect(second.authorizeUrl).toBe(first.authorizeUrl)
  })

  describe('a stored registration', () => {
    const NOW = 1_700_000_000_000
    const DAY = 24 * 60 * 60 * 1000
    const server = 's.example.com'
    async function start(ageDays: number, check: AppCheck, over: object = {}) {
      const d = deps({ checkApp: vi.fn(async () => check) })
      const app = { client_id: 'OLD', client_secret: 'S', vapid_key: '', registered_at: NOW - ageDays * DAY, ...over }
      await d.storage.setItem(appKey(server, 'https://c'), app)
      const { authorizeUrl } = await startSignin({ server, origin: 'https://c' }, d)
      return { d, app, id: new URL(authorizeUrl).searchParams.get('client_id') }
    }

    it('is not checked in its first day', async () => {
      const { d, id } = await start(0.9, 'unknown')
      expect(id).toBe('OLD')
      expect(d.checkApp).not.toHaveBeenCalled()
    })

    it('stays for good while the server knows it, so later sign-ins share one token', async () => {
      const { d, app, id } = await start(400, 'known')
      expect(id).toBe('OLD')
      expect(d.checkApp).toHaveBeenCalledWith({ server, app })
      expect(d.registerApp).not.toHaveBeenCalled()
    })

    it('is replaced when the server does not know it any more', async () => {
      const { d, id } = await start(2, 'unknown')
      expect(id).toBe('CID')
      expect(await d.storage.getItem(appKey(server, 'https://c'))).toMatchObject({ client_id: 'CID', registered_at: NOW })
    })

    it('stays when the server gives no answer', async () => {
      expect((await start(400, 'no-answer')).id).toBe('OLD')
    })

    it('lives 7 days on a server that cannot check it', async () => {
      expect((await start(6, 'unsupported')).id).toBe('OLD')
      const { d, app, id } = await start(8, 'unsupported')
      expect(id).toBe('CID')
      // Its tokens can still live, and only it can end them.
      expect(await d.storage.getItem(keptAppKey(server, 'OLD'))).toEqual(app)
    })

    it('is not kept when the server does not know it: its tokens are gone too', async () => {
      const { d } = await start(8, 'unknown')
      expect(await d.storage.getItem(keptAppKey(server, 'OLD'))).toBeNull()
    })

    it.each([
      ['scopes', { scopes: 'read' }],
      ['redirect address', { redirect_uri: 'https://c/old/callback' }],
    ])('is replaced and kept when it was made with another %s', async (_name, over) => {
      const { d, id } = await start(0, 'known', over)
      expect(id).toBe('CID')
      expect(await d.storage.getItem(keptAppKey(server, 'OLD'))).toMatchObject({ client_id: 'OLD' })
      // The new one says what it was made with, and stays.
      expect(await d.storage.getItem(appKey(server, 'https://c'))).toMatchObject({
        scopes: 'read write follow push', redirect_uri: 'https://c/api/signin/callback',
      })
      await startSignin({ server, origin: 'https://c' }, d)
      expect(d.registerApp).toHaveBeenCalledOnce()
    })

    it.each([[NOW + DAY], ['soon'], [null], [undefined]])('counts as old with the date %j', async (registered_at) => {
      const { d, id } = await start(0, 'known', { registered_at })
      expect(d.checkApp).toHaveBeenCalledOnce()
      expect(id).toBe('OLD')
      expect((await start(0, 'unsupported', { registered_at })).id).toBe('CID')
    })

    it('a storage error while keeping the old one does not stop the sign-in', async () => {
      const d = deps({ checkApp: async () => 'unsupported' as const })
      await d.storage.setItem(appKey(server, 'https://c'), { client_id: 'OLD', client_secret: 'S', vapid_key: '', registered_at: 1 })
      d.storage.getKeys = async () => { throw new Error('disk') }
      expect((await startSignin({ server, origin: 'https://c' }, d)).authorizeUrl).toContain('client_id=CID')
    })
  })

  it('a sign-in that only started keeps no registration, and its state names the one it uses', async () => {
    const d = deps()
    await startSignin({ server: 's.example.com', origin: 'https://c' }, d)
    expect(await d.storage.getItem(keptAppKey('s.example.com', 'CID'))).toBeNull()
    expect(await d.storage.getItem('state:STATE-TOKEN')).toMatchObject({ app: { client_id: 'CID', client_secret: 'SECRET' } })
  })

  it.each([{}, { client_id: '', client_secret: 'S' }, { client_id: 5, client_secret: 'S' }, { client_id: 'X' }, { client_id: 'X', client_secret: '' }])('a stored registration without a usable id and secret (%j) is replaced', async (bad) => {
    for (const registered_at of [1, 1_700_000_000_000]) {
      const d = deps()
      await d.storage.setItem(appKey('s.example.com', 'https://c'), { ...bad, registered_at })
      const { authorizeUrl } = await startSignin({ server: 's.example.com', origin: 'https://c' }, d)
      expect(authorizeUrl).toContain('client_id=CID')
    }
  })

  it.each([{}, { client_id: 'X' }])('a new registration without an id and a secret (%j) is not stored', async (bad) => {
    const d = deps({ registerApp: vi.fn(async () => bad as never) })
    await expect(startSignin({ server: 's.example.com', origin: 'https://c' }, d)).rejects.toThrow()
    expect(await d.storage.getItem(appKey('s.example.com', 'https://c'))).toBeNull()
  })

  it('strips scheme/whitespace from user-provided server', async () => {
    const d = deps()
    const res = await startSignin({ server: '  https://fosstodon.org ', origin: 'https://c' }, d)
    expect(res.authorizeUrl.startsWith('https://fosstodon.org/oauth/authorize?')).toBe(true)
  })

  it('lower-cases the server so the app is stored under one name', async () => {
    const d = deps()
    const res = await startSignin({ server: 'Fosstodon.ORG', origin: 'https://c' }, d)
    expect(res.authorizeUrl.startsWith('https://fosstodon.org/oauth/authorize?')).toBe(true)
    expect(d.registerApp).toHaveBeenCalledWith(expect.objectContaining({ server: 'fosstodon.org' }))
  })

  it('rejects empty server input', async () => {
    const d = deps()
    await expect(startSignin({ server: '', origin: 'https://c' }, d)).rejects.toThrow(/server/i)
  })

  it('marks the state of an add, and only of an add', async () => {
    const d = deps()
    await startSignin({ server: 's.example.com', origin: 'https://c', add: true }, d)
    expect(await d.storage.getItem('state:STATE-TOKEN')).toEqual({
      server: 's.example.com', origin: 'https://c', createdAt: 1_700_000_000_000, add: true, nonceHash: hashNonce('NONCE'),
      app: expect.anything(),
    })
    await startSignin({ server: 's.example.com', origin: 'https://c', add: false }, d)
    expect(await d.storage.getItem('state:STATE-TOKEN')).toEqual({
      server: 's.example.com', origin: 'https://c', createdAt: 1_700_000_000_000, nonceHash: hashNonce('NONCE'),
      app: expect.anything(),
    })
  })

  it('returns a nonce for the cookie and stores only its hash', async () => {
    const d = deps({ generateNonce: undefined })
    const res = await startSignin({ server: 's.example.com', origin: 'https://c' }, d)
    expect(res.nonce).toMatch(/^[A-Za-z0-9_-]{43}$/)
    const entry = await d.storage.getItem<{ nonceHash: string }>('state:STATE-TOKEN')
    expect(JSON.stringify(entry)).not.toContain(res.nonce)
    expect(nonceMatches(res.nonce, entry!.nonceHash)).toBe(true)
  })
})

describe('nonceMatches', () => {
  it('matches only the nonce whose hash is stored', () => {
    const hash = hashNonce('abc')
    expect(nonceMatches('abc', hash)).toBe(true)
    expect(nonceMatches('abd', hash)).toBe(false)
    expect(nonceMatches(undefined, hash)).toBe(false)
    expect(nonceMatches('', hash)).toBe(false)
    expect(nonceMatches('abc', undefined)).toBe(false)
    expect(nonceMatches('abc', 'not-hex')).toBe(false)
  })
})
