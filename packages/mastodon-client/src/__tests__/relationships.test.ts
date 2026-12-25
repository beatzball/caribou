import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { http, HttpResponse } from 'msw'
import { toUserKey } from '@beatzball/caribou-auth'
import { createCaribouClient } from '../create-client.js'
import { server } from './fixtures/server.js'
import { handlers } from './fixtures/handlers.js'
import { isWriteAck } from '../refs.js'
import type { RelationshipWriteAck, StatusWriteAck } from '../types.js'
// Mastodon always answers the whole post or relationship, never an ack.
function whole<T extends object>(r: T | StatusWriteAck | RelationshipWriteAck): T {
  if (isWriteAck(r)) throw new Error('Mastodon answered an ack')
  return r
}


beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => server.resetHandlers(...handlers))
afterAll(() => server.close())

const userKey = toUserKey('beatzball', 'fosstodon.org')

function sessionSource() {
  return {
    get: () => ({ userKey, server: 'fosstodon.org', token: 'TOKEN-1' }),
    onUnauthorized: vi.fn(),
  }
}

function relationship(id: string, patch: Record<string, unknown> = {}) {
  return {
    id, following: false, showing_reblogs: false, notifying: false, languages: [],
    followed_by: false, blocking: false, blocked_by: false, muting: false,
    muting_notifications: false, requested: false, requested_by: false,
    domain_blocking: false, endorsed: false, note: '',
    ...patch,
  }
}

describe('CaribouClient relationships', () => {
  it('fetchRelationships sends every id and returns camelCase relationships', async () => {
    let ids: string[] = []
    server.use(http.get('https://fosstodon.org/api/v1/accounts/relationships', ({ request }) => {
      ids = new URL(request.url).searchParams.getAll('id[]')
      return HttpResponse.json(ids.map((id) => relationship(id, { followed_by: true })))
    }))
    const c = createCaribouClient(userKey, sessionSource())
    const rels = await c.fetchRelationships(['1', '2'])
    expect(ids).toEqual(['1', '2'])
    expect(rels.map((r) => r.id)).toEqual(['1', '2'])
    expect(rels[0]!.followedBy).toBe(true)
  })

  it('fetchAbout asks who the reader knows among the followers', async () => {
    let ids: string[] = []
    server.use(http.get('https://fosstodon.org/api/v1/accounts/familiar_followers', ({ request }) => {
      ids = new URL(request.url).searchParams.getAll('id[]')
      return HttpResponse.json([{ id: '7', accounts: [{ id: '8', acct: 'bob', display_name: 'Bob' }] }])
    }))
    const about = await createCaribouClient(userKey, sessionSource()).fetchAbout('7')
    expect(ids).toEqual(['7'])
    expect(about.account).toBeNull()
    expect(about.known.total).toBe(1)
    expect(about.known.accounts[0]!.displayName).toBe('Bob')
  })

  it('setNote posts the text to the account\'s note on the reader\'s server, and an empty one removes it', async () => {
    const sent: unknown[] = []
    server.use(http.post('https://fosstodon.org/api/v1/accounts/:id/note', async ({ params, request }) => {
      const body = await request.json() as { comment: string }
      sent.push([params.id, body, request.headers.get('authorization')])
      return HttpResponse.json(relationship(String(params.id), { note: body.comment }))
    }))
    const c = createCaribouClient(userKey, sessionSource())
    expect((await c.setNote!('42', 'met at the quay')).note).toBe('met at the quay')
    expect((await c.setNote!('42', '')).note).toBe('')
    expect(sent).toEqual([['42', { comment: 'met at the quay' }, 'Bearer TOKEN-1'], ['42', { comment: '' }, 'Bearer TOKEN-1']])
  })

  it('follow posts to the account and returns the new relationship', async () => {
    const calls: string[] = []
    server.use(http.post('https://fosstodon.org/api/v1/accounts/:id/follow', ({ params }) => {
      calls.push(String(params.id))
      return HttpResponse.json(relationship(String(params.id), { following: true }))
    }))
    const c = createCaribouClient(userKey, sessionSource())
    const rel = whole(await c.follow({ id: '42' }))
    expect(calls).toEqual(['42'])
    expect(rel.following).toBe(true)
  })

  it('unfollow posts to the account and returns the new relationship', async () => {
    const calls: string[] = []
    server.use(http.post('https://fosstodon.org/api/v1/accounts/:id/unfollow', ({ params }) => {
      calls.push(String(params.id))
      return HttpResponse.json(relationship(String(params.id)))
    }))
    const c = createCaribouClient(userKey, sessionSource())
    const rel = whole(await c.unfollow({ id: '42' }))
    expect(calls).toEqual(['42'])
    expect(rel.following).toBe(false)
  })

  // A follow and an unfollow of the same account are different writes; a
  // shared dedup key would hand the second caller the first one's result.
  it('does not merge a follow and an unfollow of the same account', async () => {
    const calls: string[] = []
    server.use(
      http.post('https://fosstodon.org/api/v1/accounts/:id/follow', ({ params }) => {
        calls.push('follow')
        return HttpResponse.json(relationship(String(params.id), { following: true }))
      }),
      http.post('https://fosstodon.org/api/v1/accounts/:id/unfollow', ({ params }) => {
        calls.push('unfollow')
        return HttpResponse.json(relationship(String(params.id)))
      }),
    )
    const c = createCaribouClient(userKey, sessionSource())
    const [a, b] = (await Promise.all([c.follow({ id: '42' }), c.unfollow({ id: '42' })])).map(whole)
    expect(calls.sort()).toEqual(['follow', 'unfollow'])
    expect(a!.following).toBe(true)
    expect(b!.following).toBe(false)
  })

  it('normalizes an error and reports 401 as unauthorized', async () => {
    server.use(http.post('https://fosstodon.org/api/v1/accounts/:id/follow', () =>
      HttpResponse.json({ error: 'The access token is invalid' }, { status: 401 })))
    const source = sessionSource()
    const c = createCaribouClient(userKey, source)
    await expect(c.follow({ id: '42' })).rejects.toMatchObject({ code: 'unauthorized' })
    expect(source.onUnauthorized).toHaveBeenCalledOnce()
  })
})
