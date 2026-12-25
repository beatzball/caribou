import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { http, HttpResponse } from 'msw'
import { toUserKey } from '@beatzball/caribou-auth'
import { createCaribouClient } from '../create-client.js'
import type { ReportReason } from '../types.js'
import { server } from './fixtures/server.js'
import { handlers } from './fixtures/handlers.js'

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => server.resetHandlers(...handlers))
afterAll(() => server.close())

const userKey = toUserKey('alice', 'example.social')
const client = () => createCaribouClient(userKey, {
  get: () => ({ userKey, server: 'example.social', token: 'TOKEN-1' }), onUnauthorized: vi.fn(),
})

function catchReports() {
  const got: { body: Record<string, unknown>; authorization: string | null }[] = []
  server.use(http.post('https://example.social/api/v1/reports', async ({ request }) => {
    got.push({ body: await request.json() as Record<string, unknown>, authorization: request.headers.get('authorization') })
    return HttpResponse.json({ id: '1', category: 'spam', comment: '', forwarded: false, status_ids: [], rule_ids: [] })
  }))
  return got
}

describe('report', () => {
  it("sends a post's report to the reader's own server, not forwarded unless asked", async () => {
    const got = catchReports()
    await client().report({ accountId: '42', status: { id: '7' }, reason: 'spam', comment: 'ads' })
    expect(got).toEqual([{
      authorization: 'Bearer TOKEN-1',
      body: { account_id: '42', status_ids: ['7'], comment: 'ads', forward: false, category: 'spam' },
    }])
  })

  it("sends an account's report with no post, and forwards it when asked", async () => {
    const got = catchReports()
    await client().report({ accountId: '42', reason: 'other', comment: '', forward: true })
    expect(got[0]!.body).toEqual({ account_id: '42', comment: '', forward: true, category: 'other' })
  })

  it.each([['rules', 'violation'], ['misleading', 'other'], ['sexual', 'other'], ['rude', 'other']] as const)(
    '%s is %s on Mastodon', async (reason: ReportReason, category) => {
      const got = catchReports()
      await client().report({ accountId: '42', reason, comment: '' })
      expect(got[0]!.body.category).toBe(category)
    })

  it('two reports are two requests, and a refusal throws', async () => {
    const got = catchReports()
    const c = client()
    await Promise.all([c.report({ accountId: '1', reason: 'spam', comment: '' }), c.report({ accountId: '1', reason: 'spam', comment: '' })])
    expect(got).toHaveLength(2)
    server.use(http.post('https://example.social/api/v1/reports', () => HttpResponse.json({ error: 'no' }, { status: 422 })))
    await expect(c.report({ accountId: '1', reason: 'spam', comment: '' })).rejects.toThrow()
  })
})
