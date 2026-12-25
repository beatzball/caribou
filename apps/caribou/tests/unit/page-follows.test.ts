// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resolveInstanceForRoute } from '../../server/lib/resolve-instance.js'
import { followsPageData } from '../../server/lib/follows-page-data.js'

vi.mock('../../server/lib/resolve-instance.js', () => ({ resolveInstanceForRoute: vi.fn() }))
vi.mock('../../server/lib/storage.js', () => ({ getStorage: vi.fn() }))

const event = (handle: string) => ({
  context: { params: { handle } }, node: { req: {}, res: { statusCode: 200 } },
}) as unknown as Parameters<typeof followsPageData>[0]

beforeEach(() => {
  vi.mocked(resolveInstanceForRoute).mockResolvedValue({ instance: 'example.social', source: 'path' })
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('the server must not ask anyone') }))
})

describe('/@<handle>/followers and /following page data', () => {
  it('names the account and the server to ask, and reads no list', async () => {
    expect(await followsPageData(event('alice@example.social'))).toEqual({
      kind: 'list', handle: 'alice@example.social', appview: '',
      shell: { instance: 'example.social', source: 'path' },
    })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('gives the AppView for a Bluesky account', async () => {
    expect(await followsPageData(event('alice.example.com'))).toMatchObject({
      kind: 'list', appview: 'https://public.api.bsky.app',
    })
  })

  it.each(['did:plc', 'alice@@x', ''])('answers 404 for %j', async (handle) => {
    if (handle.includes('@')) vi.mocked(resolveInstanceForRoute).mockResolvedValue({ instance: null, badHost: true })
    const e = event(handle)
    expect(await followsPageData(e)).toMatchObject({ kind: 'not-found' })
    expect(e.node.res.statusCode).toBe(404)
  })
})
