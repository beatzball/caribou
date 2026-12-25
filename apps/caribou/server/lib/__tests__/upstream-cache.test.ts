import { describe, it, expect, beforeEach, vi } from 'vitest'
import type * as UpstreamCache from '../upstream-cache.js'
import type * as Guard from '../ssrf-guard.js'
import { guardOverFetch } from '../../../tests/unit/_guard-over-fetch.js'

vi.mock('../ssrf-guard.js', async (original) => guardOverFetch(await original<typeof Guard>()))

describe('cachedFetch', () => {
  let cachedFetch: typeof UpstreamCache.cachedFetch
  let TTL: typeof UpstreamCache.TTL

  beforeEach(async () => {
    vi.resetModules()
    const mod = await import('../upstream-cache.js')
    cachedFetch = mod.cachedFetch
    TTL = mod.TTL
  })

  it('returns parsed JSON on 200', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: 1 }), { status: 200, headers: { 'content-type': 'application/json' } }),
    )
    const v = await cachedFetch<{ ok: number }>('https://e.com/a', TTL.STATUS)
    expect(v.ok).toBe(1)
    fetchSpy.mockRestore()
  })

  it('serves cached value within TTL without re-fetching', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('{"v":1}', { status: 200, headers: { 'content-type': 'application/json' } }),
    )
    await cachedFetch('https://e.com/b', TTL.STATUS)
    await cachedFetch('https://e.com/b', TTL.STATUS)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    fetchSpy.mockRestore()
  })

  it('throws on non-200 and does not cache the error', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(new Response('{"v":2}', { status: 200, headers: { 'content-type': 'application/json' } }))
    await expect(cachedFetch('https://e.com/c', TTL.STATUS)).rejects.toThrow(/upstream 500/)
    const v = await cachedFetch<{ v: number }>('https://e.com/c', TTL.STATUS)
    expect(v.v).toBe(2)
    expect(fetchSpy).toHaveBeenCalledTimes(2)
    fetchSpy.mockRestore()
  })

  it('dedups concurrent in-flight requests for the same URL', async () => {
    let resolveFetch!: (r: Response) => void
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(
      () => new Promise<Response>((res) => { resolveFetch = res }),
    )
    const p1 = cachedFetch('https://e.com/d', TTL.STATUS)
    const p2 = cachedFetch('https://e.com/d', TTL.STATUS)
    // The request goes out after the DNS lookup.
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalled())
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    resolveFetch(new Response('{"v":3}', { status: 200, headers: { 'content-type': 'application/json' } }))
    expect((await p1 as { v: number }).v).toBe(3)
    expect((await p2 as { v: number }).v).toBe(3)
    fetchSpy.mockRestore()
  })

  it('shares rejection across concurrent joiners', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(null, { status: 500 }),
    )
    const p1 = cachedFetch('https://e.com/e', TTL.STATUS).catch((e) => (e as Error).message)
    const p2 = cachedFetch('https://e.com/e', TTL.STATUS).catch((e) => (e as Error).message)
    expect(await p1).toMatch(/upstream 500/)
    expect(await p2).toMatch(/upstream 500/)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    fetchSpy.mockRestore()
  })

  it('does not cache a 429, and keeps its status and Retry-After', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'retry-after': '7' } }))
      .mockResolvedValueOnce(new Response('{"v":4}', { status: 200, headers: { 'content-type': 'application/json' } }))
    const err = await cachedFetch('https://e.com/f', TTL.BLUESKY_PROFILE).catch((e: unknown) => e)
    const { UpstreamError } = await import('../upstream-cache.js')
    expect(err).toBeInstanceOf(UpstreamError)
    expect(err).toMatchObject({ status: 429, retryAfter: '7', message: 'upstream 429 https://e.com/f' })
    expect((await cachedFetch<{ v: number }>('https://e.com/f', TTL.BLUESKY_PROFILE)).v).toBe(4)
    expect(fetchSpy).toHaveBeenCalledTimes(2)
    fetchSpy.mockRestore()
  })

  it('names a 30 s TTL for each Bluesky page call, and a longer one for label definitions', () => {
    expect(TTL.BLUESKY_PROFILE).toBe(30_000)
    expect(TTL.BLUESKY_AUTHOR_FEED).toBe(30_000)
    expect(TTL.BLUESKY_THREAD).toBe(30_000)
    expect(TTL.BLUESKY_LABEL_DEFS).toBeGreaterThan(30_000)
  })

  it('drops the oldest answers when their text passes the size limit', async () => {
    const { MAX_CACHED_CHARS } = await import('../upstream-cache.js')
    const body = JSON.stringify('a'.repeat(MAX_CACHED_CHARS / 4))
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(body, { status: 200 }))
    for (const n of [1, 2, 3, 4]) await cachedFetch(`https://e.com/large${n}`, TTL.STATUS)
    await cachedFetch('https://e.com/large4', TTL.STATUS)
    expect(fetchSpy).toHaveBeenCalledTimes(4)
    await cachedFetch('https://e.com/large1', TTL.STATUS)
    expect(fetchSpy).toHaveBeenCalledTimes(5)
    fetchSpy.mockRestore()
  })

  it('lets go of an answer when its time is over, without a new request', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    // The cache's own clock.
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => Date.now())
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{"v":1}', { status: 200 }))
    try {
      const { answers } = await import('../upstream-cache.js')
      await cachedFetch('https://e.com/short', TTL.PUBLIC_TIMELINE)
      await cachedFetch('https://e.com/long', TTL.PROFILE)
      expect(answers.size).toBe(2)
      vi.advanceTimersByTime(TTL.PUBLIC_TIMELINE + 10)
      expect([...answers.keys()]).toEqual(['https://e.com/long'])
    } finally {
      fetchSpy.mockRestore()
      clock.mockRestore()
      vi.useRealTimers()
    }
  })

  describe('a refusal (401 or 403) is kept for REFUSAL_TTL_MS', () => {
    const answer = (status: number) => new Response('{}', { status, headers: { 'content-type': 'application/json' } })

    it.each([401, 403])('a %i is not asked again inside the window, and is asked again after it', async (status) => {
      const mod = await import('../upstream-cache.js')
      let now = 1_000_000
      const clock = vi.spyOn(Date, 'now').mockImplementation(() => now)
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => answer(status))
      const url = `https://refuses.example.com/r${status}`
      await expect(cachedFetch(url, TTL.PROFILE)).rejects.toMatchObject({ status })
      now += mod.REFUSAL_TTL_MS - 1
      await expect(cachedFetch(url, TTL.PROFILE)).rejects.toMatchObject({ status })
      expect(fetchSpy).toHaveBeenCalledTimes(1)
      now += 2
      await expect(cachedFetch(url, TTL.PROFILE)).rejects.toMatchObject({ status })
      expect(fetchSpy).toHaveBeenCalledTimes(2)
      // Another path on the same host is its own entry.
      await expect(cachedFetch('https://refuses.example.com/other', TTL.PROFILE)).rejects.toMatchObject({ status })
      expect(fetchSpy).toHaveBeenCalledTimes(3)
      expect(mod.REFUSAL_TTL_MS).toBe(60_000)
      fetchSpy.mockRestore()
      clock.mockRestore()
    })

    // #352: Mastodon's answer for a feed that needs a token.
    it('a 422 to a feed read is a feed refusal, and is kept', async () => {
      const mod = await import('../upstream-cache.js')
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => answer(422))
      const err = await cachedFetch('https://refuses.example.com/feed', TTL.PUBLIC_TIMELINE, { feed: true }).catch((e: unknown) => e)
      expect(mod.isFeedRefusal(err)).toBe(true)
      expect(mod.isRefusal(err)).toBe(false)
      await expect(cachedFetch('https://refuses.example.com/feed', TTL.PUBLIC_TIMELINE, { feed: true })).rejects.toBe(err)
      expect(fetchSpy).toHaveBeenCalledTimes(1)
      fetchSpy.mockRestore()
    })

    it('a 422 to any other read is no refusal, and is asked again at once', async () => {
      const mod = await import('../upstream-cache.js')
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => answer(422))
      const err = await cachedFetch('https://e.com/invalid', TTL.PUBLIC_TIMELINE).catch((e: unknown) => e)
      expect(mod.isFeedRefusal(err)).toBe(false)
      await expect(cachedFetch('https://e.com/invalid', TTL.PUBLIC_TIMELINE)).rejects.toMatchObject({ status: 422 })
      expect(fetchSpy).toHaveBeenCalledTimes(2)
      fetchSpy.mockRestore()
    })

    it.each([401, 403])('a %i is a feed refusal too; a 500 is not', async (status) => {
      const { isFeedRefusal, UpstreamError } = await import('../upstream-cache.js')
      expect(isFeedRefusal(new UpstreamError(status, null, 'https://e.com'))).toBe(true)
      expect(isFeedRefusal(new UpstreamError(500, null, 'https://e.com'))).toBe(false)
    })

    it.each([404, 429, 500])('a %i is asked again at once', async (status) => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => answer(status))
      const url = `https://e.com/again${status}`
      await expect(cachedFetch(url, TTL.PROFILE)).rejects.toMatchObject({ status })
      await expect(cachedFetch(url, TTL.PROFILE)).rejects.toMatchObject({ status })
      expect(fetchSpy).toHaveBeenCalledTimes(2)
      fetchSpy.mockRestore()
    })
  })
})
