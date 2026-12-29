import { describe, it, expect, beforeEach, vi } from 'vitest'
import type * as H3 from 'nitro/h3'
import type * as HandlePage from '../@[handle].js'
import { resolveInstanceForRoute } from '../../server/lib/resolve-instance.js'
import { UpstreamError } from '../../server/lib/upstream-cache.js'
import {
  fetchAccountByHandle, fetchAccountStatuses, fetchPinnedStatuses,
} from '../../server/lib/mastodon-public.js'

vi.mock('../../server/lib/resolve-instance.js', () => ({ resolveInstanceForRoute: vi.fn() }))
vi.mock('../../server/lib/mastodon-public.js', () => ({
  fetchAccountByHandle: vi.fn(),
  fetchAccountStatuses: vi.fn(),
  fetchPinnedStatuses: vi.fn(async () => []),
}))
vi.mock('../../server/lib/storage.js', () => ({
  getStorage: () => ({ getItem: async () => null }),
}))
vi.mock('nitro/h3', async () => {
  const actual = await vi.importActual<typeof H3>('nitro/h3')
  return {
    ...actual,
    getRequestURL: () => new URL('http://localhost:3000/'),
    getRouterParams: (event: { context?: { params?: Record<string, string> } }) =>
      event.context?.params ?? {},
    getQuery: (event: { url?: string }) => {
      const url = event?.url ?? ''
      const q: Record<string, string> = {}
      const match = url.match(/\?(.+)$/)
      if (match) for (const pair of match[1]!.split('&')) {
        const [k, v] = pair.split('=')
        if (k) q[k] = decodeURIComponent(v ?? '')
      }
      return q
    },
  }
})

describe('/@[handle] pageData', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns ok with account + statuses + tab=posts when no tab param', async () => {
    vi.mocked(resolveInstanceForRoute).mockResolvedValue({
      instance: 'mastodon.social', source: 'cookie',
    })
    vi.mocked(fetchAccountByHandle).mockResolvedValue(
      { id: '42', acct: 'alice@example.social' } as Awaited<ReturnType<typeof fetchAccountByHandle>>,
    )
    vi.mocked(fetchAccountStatuses).mockResolvedValue(
      [{ id: '99' }] as Awaited<ReturnType<typeof fetchAccountStatuses>>,
    )
    const event = {
      context: { params: { handle: 'alice@example.social' } },
      url: '/@alice@example.social',
    } as unknown as Parameters<typeof HandlePage.pageData.fetcher>[0]
    const { pageData } = await import('../@[handle].js')
    const result = await pageData.fetcher(event)
    expect(result).toMatchObject({
      kind: 'ok',
      account: { id: '42' },
      tab: 'posts',
      nextCursor: '99',
    })
  })

  it('pre-sanitizes status content and account.note at the SSR boundary', async () => {
    vi.mocked(resolveInstanceForRoute).mockResolvedValue({
      instance: 'mastodon.social', source: 'cookie',
    })
    vi.mocked(fetchAccountByHandle).mockResolvedValue(
      { id: '42', note: '<p>bio</p><script>alert(1)</script>' } as Awaited<ReturnType<typeof fetchAccountByHandle>>,
    )
    vi.mocked(fetchAccountStatuses).mockResolvedValue(
      [{ id: '99', content: '<p>hi</p><script>alert(2)</script>' }] as Awaited<ReturnType<typeof fetchAccountStatuses>>,
    )
    const event = {
      context: { params: { handle: 'alice@example.social' } },
      url: '/@alice@example.social',
    } as unknown as Parameters<typeof HandlePage.pageData.fetcher>[0]
    const { pageData } = await import('../@[handle].js')
    const result = await pageData.fetcher(event) as Extract<
      Awaited<ReturnType<typeof HandlePage.pageData.fetcher>>,
      { kind: 'ok' }
    >
    expect(result.kind).toBe('ok')
    expect(result.account.note).toContain('<p>bio</p>')
    expect(result.account.note).not.toContain('<script>')
    expect(result.statuses[0]!.content).toContain('<p>hi</p>')
    expect(result.statuses[0]!.content).not.toContain('<script>')
  })

  describe('pinned posts', () => {
    type Ok = Extract<Awaited<ReturnType<typeof HandlePage.pageData.fetcher>>, { kind: 'ok' }>
    const read = async (query = '') => {
      vi.mocked(resolveInstanceForRoute).mockResolvedValue({ instance: 'mastodon.social', source: 'cookie' })
      vi.mocked(fetchAccountByHandle).mockResolvedValue({ id: '42' } as Awaited<ReturnType<typeof fetchAccountByHandle>>)
      vi.mocked(fetchAccountStatuses).mockResolvedValue(
        [{ id: '99' }, { id: '7' }] as Awaited<ReturnType<typeof fetchAccountStatuses>>)
      const { pageData } = await import('../@[handle].js')
      return await pageData.fetcher({
        context: { params: { handle: 'alice@example.social' } }, url: `/@alice@example.social${query}`,
      } as unknown as Parameters<typeof HandlePage.pageData.fetcher>[0]) as Ok
    }

    const pin = (id: string, content: string) => ({ id, content, createdAt: '2024-01-01T00:00:00.000Z', account: { acct: 'alice' } })

    it('come first, clean, not a second time, and the cursor stays the last post the server sent', async () => {
      vi.mocked(fetchPinnedStatuses).mockResolvedValueOnce(
        [pin('7', '<p>hi</p><script>x</script>')] as unknown as Awaited<ReturnType<typeof fetchPinnedStatuses>>)
      const page = await read()
      expect(page.pinned!.map((s) => s.id)).toEqual(['7'])
      expect(page.pinned![0]!.content).not.toContain('<script>')
      expect(page.statuses.map((s) => s.id)).toEqual(['99'])
      expect(page.nextCursor).toBe('7')
    })

    it.each([
      ['never comes', new Promise(() => {}), []],
      ['is an error object', Promise.resolve({ error: 'down' }), []],
      ['has a bad entry', Promise.resolve([null, { id: '5' }, pin('6', '')]), ['6']],
    ])('an answer that %s costs those pins only', async (_name, answer, shown) => {
      vi.mocked(fetchPinnedStatuses).mockReturnValueOnce(answer as ReturnType<typeof fetchPinnedStatuses>)
      const page = await read()
      expect(page.kind).toBe('ok')
      expect(page.pinned!.map((s) => s.id)).toEqual(shown)
      expect(page.statuses.map((s) => s.id)).toEqual(['99', '7'])
      expect(page.nextCursor).toBe('7')
    }, 4000)

    it('that fail to load do not fail the page', async () => {
      vi.mocked(fetchPinnedStatuses).mockRejectedValueOnce(new Error('503'))
      const page = await read()
      expect(page.statuses.map((s) => s.id)).toEqual(['99', '7'])
    })

    it.each(['?tab=replies', '?tab=media', '?max_id=99'])('are not asked for on %s', async (query) => {
      await read(query)
      expect(fetchPinnedStatuses).not.toHaveBeenCalled()
    })
  })

  it('pre-sanitizes the boosted status inside a reblog', async () => {
    vi.mocked(resolveInstanceForRoute).mockResolvedValue({
      instance: 'mastodon.social', source: 'cookie',
    })
    vi.mocked(fetchAccountByHandle).mockResolvedValue(
      { id: '42' } as Awaited<ReturnType<typeof fetchAccountByHandle>>,
    )
    vi.mocked(fetchAccountStatuses).mockResolvedValue(
      [{ id: '99', content: '', reblog: { id: '98', content: '<p>boosted</p><script>alert(3)</script>' } }] as
        Awaited<ReturnType<typeof fetchAccountStatuses>>,
    )
    const event = {
      context: { params: { handle: 'alice@example.social' } },
      url: '/@alice@example.social',
    } as unknown as Parameters<typeof HandlePage.pageData.fetcher>[0]
    const { pageData } = await import('../@[handle].js')
    const result = await pageData.fetcher(event) as Extract<
      Awaited<ReturnType<typeof HandlePage.pageData.fetcher>>,
      { kind: 'ok' }
    >
    expect(result.statuses[0]!.reblog!.content).toContain('<p>boosted</p>')
    expect(result.statuses[0]!.reblog!.content).not.toContain('<script>')
  })

  it('passes tab=media to fetchAccountStatuses when tab=media', async () => {
    vi.mocked(resolveInstanceForRoute).mockResolvedValue({
      instance: 'mastodon.social', source: 'cookie',
    })
    vi.mocked(fetchAccountByHandle).mockResolvedValue(
      { id: '42' } as Awaited<ReturnType<typeof fetchAccountByHandle>>,
    )
    vi.mocked(fetchAccountStatuses).mockResolvedValue([])
    const event = {
      context: { params: { handle: 'alice@example.social' } },
      url: '/@alice@example.social?tab=media',
    } as unknown as Parameters<typeof HandlePage.pageData.fetcher>[0]
    const { pageData } = await import('../@[handle].js')
    await pageData.fetcher(event)
    expect(fetchAccountStatuses).toHaveBeenCalledWith(
      '42', expect.objectContaining({ tab: 'media' }),
    )
  })

  it('passes max_id to fetchAccountStatuses for the no-JavaScript "Older posts" link', async () => {
    vi.mocked(resolveInstanceForRoute).mockResolvedValue({
      instance: 'mastodon.social', source: 'cookie',
    })
    vi.mocked(fetchAccountByHandle).mockResolvedValue(
      { id: '42' } as Awaited<ReturnType<typeof fetchAccountByHandle>>,
    )
    vi.mocked(fetchAccountStatuses).mockResolvedValue([])
    const event = {
      context: { params: { handle: 'alice@example.social' } },
      url: '/@alice@example.social?tab=replies&max_id=77',
    } as unknown as Parameters<typeof HandlePage.pageData.fetcher>[0]
    const { pageData } = await import('../@[handle].js')
    const result = await pageData.fetcher(event)
    expect(fetchAccountStatuses).toHaveBeenCalledWith(
      '42', expect.objectContaining({ tab: 'replies', maxId: '77' }),
    )
    // An empty page has no last status, so there is no next page to link to.
    expect(result).toMatchObject({ kind: 'ok', tab: 'replies', nextCursor: null, older: true })
  })

  it('returns error when the account lookup rejects', async () => {
    vi.mocked(resolveInstanceForRoute).mockResolvedValue({
      instance: 'mastodon.social', source: 'cookie',
    })
    vi.mocked(fetchAccountByHandle).mockRejectedValue(new Error('404'))
    const event = {
      context: { params: { handle: 'nobody@example.social' } },
      url: '/@nobody@example.social',
    } as unknown as Parameters<typeof HandlePage.pageData.fetcher>[0]
    const { pageData } = await import('../@[handle].js')
    const result = await pageData.fetcher(event)
    expect(result).toMatchObject({ kind: 'error', handle: 'nobody@example.social' })
    expect(vi.mocked(fetchAccountStatuses)).not.toHaveBeenCalled()
  })

  it('only the account lookup can say that the account is missing', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(resolveInstanceForRoute).mockResolvedValue({ instance: 'mastodon.social', source: 'cookie' })
    const { pageData } = await import('../@[handle].js')
    const load = () => pageData.fetcher({
      context: { params: { handle: 'alice@example.social' } }, url: '/@alice@example.social?max_id=nope',
    } as unknown as Parameters<typeof HandlePage.pageData.fetcher>[0])

    vi.mocked(fetchAccountByHandle).mockRejectedValue(new UpstreamError(404, null, 'x'))
    expect(await load()).toMatchObject({ kind: 'error', missing: true })

    vi.mocked(fetchAccountByHandle).mockResolvedValue({ id: '42' } as Awaited<ReturnType<typeof fetchAccountByHandle>>)
    vi.mocked(fetchAccountStatuses).mockRejectedValue(new UpstreamError(404, null, 'x'))
    const posts = await load()
    expect(posts).toMatchObject({ kind: 'error' })
    expect(posts).not.toHaveProperty('missing')
  })

  it('returns auth-required for bare handle when no instance cookie', async () => {
    vi.mocked(resolveInstanceForRoute).mockResolvedValue({ instance: null })
    const event = {
      context: { params: { handle: 'alice' } },
      url: '/@alice',
    } as unknown as Parameters<typeof HandlePage.pageData.fetcher>[0]
    const { pageData } = await import('../@[handle].js')
    const result = await pageData.fetcher(event)
    expect(result.kind).toBe('auth-required')
  })

  // /@me is an auth-required route per the Plan 3 spec §8.8: the user's own
  // profile requires the access token that lives only in localStorage, so the
  // server must not perform a public lookup. It returns an auth-required
  // placeholder regardless of the cookie state; the client-side swap (mirror
  // of /home) hydrates the real profile from the active userKey.
  it('returns auth-required for /@me without calling the public lookup, even when signed in', async () => {
    vi.mocked(resolveInstanceForRoute).mockResolvedValue({
      instance: 'mastodon.social', source: 'cookie',
    })
    const event = {
      context: { params: { handle: 'me' } },
      url: '/@me',
    } as unknown as Parameters<typeof HandlePage.pageData.fetcher>[0]
    const { pageData } = await import('../@[handle].js')
    const result = await pageData.fetcher(event)
    expect(result.kind).toBe('auth-required')
    expect(result).toMatchObject({ handle: 'me', shell: { instance: 'mastodon.social' } })
    expect(vi.mocked(fetchAccountByHandle)).not.toHaveBeenCalled()
    expect(vi.mocked(fetchAccountStatuses)).not.toHaveBeenCalled()
  })

  it('decodes the handle segment as the client does: %40 is a remote Mastodon handle', async () => {
    vi.mocked(resolveInstanceForRoute).mockResolvedValue({ instance: 'example.social', source: 'path' })
    vi.mocked(fetchAccountByHandle).mockResolvedValue({ id: '42', acct: 'alice@example.social' } as Awaited<ReturnType<typeof fetchAccountByHandle>>)
    vi.mocked(fetchAccountStatuses).mockResolvedValue([])
    const event = {
      context: { params: { handle: 'alice%40example.social' } },
      url: '/@alice%40example.social',
    } as unknown as Parameters<typeof HandlePage.pageData.fetcher>[0]
    const { pageData } = await import('../@[handle].js')
    const result = await pageData.fetcher(event)
    expect(result).toMatchObject({ kind: 'ok', handle: 'alice@example.social' })
    expect(vi.mocked(resolveInstanceForRoute)).toHaveBeenCalledWith(event, { handle: 'alice@example.social' }, expect.anything())
  })
})
