import { describe, expect, it, vi } from 'vitest'
import { startSignin, type StartSigninDeps } from '../../server/lib/signin-start.js'
import { hashNonce, nonceMatches } from '../../server/lib/signin-binding.js'
import { APP_TTL_MS, appKey, keptAppKey } from '../../server/lib/storage.js'

function mem(): Pick<StartSigninDeps, 'storage'> {
  const store = new Map<string, unknown>()
  return {
    storage: {
      getItem: async <T = unknown>(k: string) => (store.get(k) ?? null) as T | null,
      setItem: async (k, v) => { store.set(k, v) },
      removeItem: async (k) => { store.delete(k) },
    },
  }
}

function deps(overrides: Partial<StartSigninDeps> = {}): StartSigninDeps {
  return {
    ...mem(),
    registerApp: vi.fn(async () => ({
      client_id: 'CID', client_secret: 'SECRET', vapid_key: 'VK',
    })),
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

  it('re-registers when cached entry is past TTL', async () => {
    const d = deps({
      now: (() => { let t = 0; return () => (t += 8 * 24 * 60 * 60 * 1000) })(),
    })
    await startSignin({ server: 's.example.com', origin: 'https://c' }, d)
    await startSignin({ server: 's.example.com', origin: 'https://c' }, d)
    expect(d.registerApp).toHaveBeenCalledTimes(2)
  })

  it('keeps every registration, also one that a newer one replaced (#365)', async () => {
    const d = deps()
    const server = 's.example.com'
    // Stored before registrations were kept.
    await d.storage.setItem(appKey(server, 'https://c'), { client_id: 'OLD', client_secret: 'S', vapid_key: '', registered_at: 1_700_000_000_000 - APP_TTL_MS - 1 })
    await startSignin({ server, origin: 'https://c' }, d)
    expect(await d.storage.getItem(appKey(server, 'https://c'))).toMatchObject({ client_id: 'CID' })
    expect(await d.storage.getItem(keptAppKey(server, 'OLD'))).toMatchObject({ client_id: 'OLD', client_secret: 'S' })
    expect(await d.storage.getItem(keptAppKey(server, 'CID'))).toMatchObject({ client_id: 'CID' })
  })

  it.each([{}, { client_id: '' }, { client_id: 5 }])('a stored registration without a usable id (%j) is replaced', async (bad) => {
    for (const registered_at of [1, 1_700_000_000_000]) {
      const d = deps()
      await d.storage.setItem(appKey('s.example.com', 'https://c'), { ...bad, registered_at })
      const { authorizeUrl } = await startSignin({ server: 's.example.com', origin: 'https://c' }, d)
      expect(authorizeUrl).toContain('client_id=CID')
    }
  })

  it('a new registration without a usable id is not stored', async () => {
    const d = deps({ registerApp: vi.fn(async () => ({}) as never) })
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
    })
    await startSignin({ server: 's.example.com', origin: 'https://c', add: false }, d)
    expect(await d.storage.getItem('state:STATE-TOKEN')).toEqual({
      server: 's.example.com', origin: 'https://c', createdAt: 1_700_000_000_000, nonceHash: hashNonce('NONCE'),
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
