// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import type * as Guard from '../../server/lib/ssrf-guard.js'
import { checkMastodonApp } from '../../server/lib/signin-start.js'

// Whether a server still knows a stored registration (README, "The app
// registration"), against a fake server.
vi.mock('../../server/lib/ssrf-guard.js', async (original) => {
  const { guardOverFetch } = await import('./_guard-over-fetch.js')
  return guardOverFetch(await original<typeof Guard>())
})
afterEach(() => { vi.unstubAllGlobals() })

const app = { client_id: 'CID', client_secret: 'SECRET', vapid_key: '', registered_at: 1 }

describe('checkMastodonApp', () => {
  it.each([
    [200, 'known'], [401, 'unknown'], [400, 'unsupported'], [404, 'unsupported'],
    [403, 'no-answer'], [408, 'no-answer'], [429, 'no-answer'], [500, 'no-answer'], [503, 'no-answer'],
  ])('a %i means %s', async (status, expected) => {
    const fetched = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}', { status }))
    vi.stubGlobal('fetch', fetched)
    expect(await checkMastodonApp({ server: 'one.example.com', app })).toBe(expected)
    const [url, init] = fetched.mock.calls[0]!
    expect(url).toBe('https://one.example.com/oauth/token')
    expect(Object.fromEntries(new URLSearchParams(init.body as string))).toEqual({
      grant_type: 'client_credentials', client_id: 'CID', client_secret: 'SECRET', scope: 'read',
    })
  })

  it('a failed request is no answer', async () => {
    vi.stubGlobal('fetch', async () => { throw new Error('offline') })
    expect(await checkMastodonApp({ server: 'one.example.com', app })).toBe('no-answer')
  })
})
