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

const UNKNOWN = { error: 'invalid_client', error_description: 'unknown client' }
type Answer = () => Response
const answer = (status: number, body: unknown = {}): Answer => () =>
  typeof body === 'string' ? new Response(body, { status }) : Response.json(body, { status })

// The server's answers for the stored registration and for a made-up one.
async function check(own: Answer, madeUp: Answer = answer(401, UNKNOWN)) {
  const forms: Record<string, string>[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    expect(url).toBe('https://one.example.com/oauth/token')
    const form = Object.fromEntries(new URLSearchParams(init.body as string))
    forms.push(form)
    return (form.client_id === 'CID' ? own : madeUp)()
  })
  return { result: await checkMastodonApp({ server: 'one.example.com', app }), forms }
}

describe('checkMastodonApp', () => {
  it('sends the same request for the stored registration and for a made-up one', async () => {
    const { forms } = await check(answer(200))
    expect(forms).toHaveLength(2)
    const [own, other] = forms[0]!.client_id === 'CID' ? forms : [forms[1], forms[0]]
    expect(own).toEqual({ grant_type: 'client_credentials', client_id: 'CID', client_secret: 'SECRET', scope: 'read' })
    expect(other).toEqual({ ...own, client_id: expect.any(String), client_secret: expect.any(String) })
    expect(other!.client_secret).not.toBe('SECRET')
  })

  it.each([
    ['known', 'the made-up one is a 401', answer(401, UNKNOWN)],
    ['known', 'the made-up one is a 400', answer(400)],
    // As Sharkey and Takahe do.
    ['unsupported', 'the made-up one is a 200 too', answer(200)],
    ['no-answer', 'the made-up one is a 503', answer(503)],
    ['no-answer', 'the made-up one is a 429', answer(429)],
    ['no-answer', 'the made-up one gets no answer', () => { throw new Error('offline') }],
  ])('a 200 is %s when %s', async (expected, _name, madeUp) => {
    expect((await check(answer(200), madeUp)).result).toBe(expected)
  })

  it.each([
    ['unknown', 401, UNKNOWN],
    ['unsupported', 401, { error: 'something else' }],
    ['unsupported', 401, '<html>proxy</html>'],
    ['unsupported', 401, 'null'],
    ['unsupported', 400, UNKNOWN],
    ['unsupported', 404, {}],
    ['no-answer', 403, {}],
    ['no-answer', 408, {}],
    ['no-answer', 429, {}],
    ['no-answer', 500, {}],
    ['no-answer', 503, {}],
  ])('it is %s for a %i with %j', async (expected, status, body) => {
    expect((await check(answer(status, body))).result).toBe(expected)
  })

  it('a failed request is no answer', async () => {
    expect((await check(() => { throw new Error('offline') })).result).toBe('no-answer')
  })
})
