import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import type * as H3 from 'nitro/h3'
import { setResponseStatus } from 'nitro/h3'
import type * as StatusPage from '../@[handle]/[statusId].js'
import { getInstance } from '../../server/lib/instance-cookie.js'
import {
  fetchStatus, fetchThreadContext,
} from '../../server/lib/mastodon-public.js'
import { UpstreamError } from '../../server/lib/upstream-cache.js'
import { FIRST_SERVER_MS } from '../../server/lib/read-post.js'

vi.mock('../../server/lib/instance-cookie.js', () => ({ getInstance: vi.fn() }))
vi.mock('../../server/lib/mastodon-public.js', () => ({
  fetchStatus: vi.fn(),
  fetchThreadContext: vi.fn(),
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
    getQuery: (event: { context?: { query?: Record<string, unknown> } }) => event.context?.query ?? {},
    setResponseStatus: vi.fn(),
  }
})

type Ctx = Awaited<ReturnType<typeof fetchThreadContext>>
/** A post as the API gives it: `acct` has no host when it is local there. */
const post = (id: string, acct: string, content = 'hi') =>
  ({ id, content, createdAt: '2026-04-28T12:00:00Z', account: { acct } }) as Awaited<ReturnType<typeof fetchStatus>>
const EMPTY: Ctx = { ancestors: [], descendants: [] }

describe('/@[handle]/[statusId] pageData', () => {
  beforeEach(() => vi.clearAllMocks())

  it('queries the cookie host (home) first, not the path host', async () => {
    // Cross-software federation hazard: status ids are minted per-instance.
    // The id encoded in the URL came from a card the user saw in their home
    // timeline, so we ask the cookie host first even if the handle
    // is qualified with a foreign host (Flipboard, Misskey, etc.).
    vi.mocked(getInstance).mockResolvedValue('home.example')
    vi.mocked(fetchStatus).mockResolvedValue(
      post('99', 'smithsonianmag@flipboard.com'),
    )
    vi.mocked(fetchThreadContext).mockResolvedValue({
      ancestors: [post('90', 'x')] as Awaited<ReturnType<typeof fetchThreadContext>>['ancestors'],
      descendants: [post('100', 'x')] as Awaited<ReturnType<typeof fetchThreadContext>>['descendants'],
    })
    const event = {
      context: { params: { handle: 'smithsonianmag@flipboard.com', statusId: '99' } },
    } as unknown as Parameters<typeof StatusPage.pageData.fetcher>[0]
    const { pageData } = await import('../@[handle]/[statusId].js')
    const result = await pageData.fetcher(event)
    expect(result.kind).toBe('ok')
    if (result.kind !== 'ok') throw new Error('expected ok')
    expect(vi.mocked(fetchStatus)).toHaveBeenCalledWith('99', { instance: 'home.example' })
    expect(vi.mocked(fetchThreadContext)).toHaveBeenCalledWith('99', { instance: 'home.example' })
    expect(result.ancestors).toHaveLength(1)
    expect(result.descendants).toHaveLength(1)
  })

  // The old app rendered the thread only in the browser, where the card
  // sanitizes. The server renders it now, so the fetcher must clean every
  // status before the renderer sees it.
  it('pre-sanitizes the focused status, its ancestors and its descendants', async () => {
    vi.mocked(getInstance).mockResolvedValue('home.example')
    vi.mocked(fetchStatus).mockResolvedValue(
      post('99', 'alice@example.social', '<p>focused</p><script>alert(1)</script>'),
    )
    vi.mocked(fetchThreadContext).mockResolvedValue({
      ancestors: [post('90', 'x', '<p>up</p><script>alert(2)</script>')] as
        Awaited<ReturnType<typeof fetchThreadContext>>['ancestors'],
      descendants: [{
        ...post('100', 'x'), reblog: post('101', 'x', '<p>down</p><script>alert(3)</script>'),
      }] as Awaited<ReturnType<typeof fetchThreadContext>>['descendants'],
    })
    const event = {
      context: { params: { handle: 'alice@example.social', statusId: '99' } },
    } as unknown as Parameters<typeof StatusPage.pageData.fetcher>[0]
    const { pageData } = await import('../@[handle]/[statusId].js')
    const result = await pageData.fetcher(event)
    if (result.kind !== 'ok') throw new Error('expected ok')
    expect(result.focused.content).toBe('<p>focused</p>')
    expect(result.ancestors[0]!.content).toBe('<p>up</p>')
    expect(result.descendants[0]!.reblog!.content).toBe('<p>down</p>')
    expect(JSON.stringify(result)).not.toContain('<script>')
  })

  it('still renders the focused status when the context fetch rejects', async () => {
    vi.mocked(getInstance).mockResolvedValue('home.example')
    vi.mocked(fetchStatus).mockResolvedValue(
      post('99', 'alice@example.social'),
    )
    vi.mocked(fetchThreadContext).mockRejectedValue(new Error('503'))
    const event = {
      context: { params: { handle: 'alice@example.social', statusId: '99' } },
    } as unknown as Parameters<typeof StatusPage.pageData.fetcher>[0]
    const { pageData } = await import('../@[handle]/[statusId].js')
    const result = await pageData.fetcher(event)
    expect(result).toMatchObject({ kind: 'ok', focused: { id: '99' }, ancestors: [], descendants: [] })
  })

  it('returns auth-required for a bare handle when no cookie host is set', async () => {
    vi.mocked(getInstance).mockResolvedValue(undefined)
    const event = {
      context: { params: { handle: 'alice', statusId: '99' } },
    } as unknown as Parameters<typeof StatusPage.pageData.fetcher>[0]
    const { pageData } = await import('../@[handle]/[statusId].js')
    const result = await pageData.fetcher(event)
    expect(result.kind).toBe('auth-required')
    expect(vi.mocked(fetchStatus)).not.toHaveBeenCalled()
  })

  it('decodes URL-encoded statusId from the path', async () => {
    // Some non-Mastodon bridges produce ids with `/` or `:`. The card encodes
    // them via encodeURIComponent; the page must decode before fetching.
    vi.mocked(getInstance).mockResolvedValue('home.example')
    vi.mocked(fetchStatus).mockResolvedValue(
      post('weird:id/here', 'a'),
    )
    vi.mocked(fetchThreadContext).mockResolvedValue({ ancestors: [], descendants: [] })
    const event = {
      context: { params: { handle: 'a', statusId: 'weird%3Aid%2Fhere' } },
    } as unknown as Parameters<typeof StatusPage.pageData.fetcher>[0]
    const { pageData } = await import('../@[handle]/[statusId].js')
    await pageData.fetcher(event)
    expect(vi.mocked(fetchStatus))
      .toHaveBeenCalledWith('weird:id/here', { instance: 'home.example' })
  })

  it('returns error when fetchStatus rejects', async () => {
    vi.mocked(getInstance).mockResolvedValue('home.example')
    vi.mocked(fetchStatus).mockRejectedValue(new Error('404'))
    vi.mocked(fetchThreadContext).mockResolvedValue({ ancestors: [], descendants: [] })
    const event = {
      context: { params: { handle: 'alice@example.social', statusId: '99' } },
    } as unknown as Parameters<typeof StatusPage.pageData.fetcher>[0]
    const { pageData } = await import('../@[handle]/[statusId].js')
    const result = await pageData.fetcher(event)
    expect(result.kind).toBe('error')
  })
})

// README, "Post addresses" (#356): the reader's server first, then the
// author's, and never a post by anyone else.
describe('/@[handle]/[statusId] pageData — whose id', () => {
  const HOME = 'home.example.com'
  const AUTHOR = 'b.example.com'
  const HANDLE = `carol@${AUTHOR}`
  // What each server answers, by `<server>/<id>`. Anything else is a 404.
  let posts: Record<string, ReturnType<typeof post>> = {}
  const asked = () => vi.mocked(fetchStatus).mock.calls.map(([id, o]) => `${o.instance}/${id}`)

  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    posts = {}
    vi.mocked(getInstance).mockResolvedValue(undefined)
    vi.mocked(fetchStatus).mockImplementation(async (id, { instance }) => {
      const found = posts[`${instance}/${id}`]
      if (!found) throw new UpstreamError(404, null, 'x')
      return found
    })
    vi.mocked(fetchThreadContext).mockResolvedValue(EMPTY)
  })

  async function load(handle: string, statusId: string, origin?: unknown) {
    const { pageData } = await import('../@[handle]/[statusId].js')
    return pageData.fetcher({
      context: { params: { handle, statusId }, query: origin === undefined ? {} : { origin } },
    } as unknown as Parameters<typeof StatusPage.pageData.fetcher>[0])
  }

  it('no cookie, with an origin id: the author\'s server, by that id', async () => {
    posts[`${AUTHOR}/7`] = post('7', 'carol')
    const data = await load(HANDLE, '99', '7')
    expect(data).toMatchObject({ kind: 'ok', focused: { id: '7' }, statusId: '7', shell: { instance: AUTHOR, source: 'path' } })
    // No cookie: whichever server the reader is on may know the path id.
    expect(data).toMatchObject({ own: { instance: null, statusId: '99' } })
    expect(asked()).toEqual([`${AUTHOR}/7`])
  })

  it('no cookie, an old link from the author\'s own server\'s list: the path id works there', async () => {
    posts[`${AUTHOR}/7`] = post('7', 'carol')
    expect(await load(`@${HANDLE}`, '7')).toMatchObject({ kind: 'ok', statusId: '7' })
  })

  it('a cookie whose server has the post: as before, and the author\'s server is not asked', async () => {
    vi.mocked(getInstance).mockResolvedValue(HOME)
    posts[`${HOME}/99`] = post('99', HANDLE)
    const data = await load(HANDLE, '99', '7')
    expect(data).toMatchObject({ kind: 'ok', statusId: '99', shell: { instance: HOME, source: 'cookie' } })
    expect(asked()).toEqual([`${HOME}/99`])
  })

  it('a cookie whose server is the author\'s: the origin id, once', async () => {
    vi.mocked(getInstance).mockResolvedValue(AUTHOR)
    posts[`${AUTHOR}/7`] = post('7', 'carol')
    expect(await load(HANDLE, '99', '7')).toMatchObject({ kind: 'ok', statusId: '7', shell: { source: 'cookie' } })
    expect(asked()).toEqual([`${AUTHOR}/7`])
  })

  it('the wrong id on the cookie\'s server (a 404): the public copy, and where the reader\'s own may be', async () => {
    vi.mocked(getInstance).mockResolvedValue(HOME)
    posts[`${AUTHOR}/7`] = post('7', 'carol')
    expect(await load(HANDLE, '99', '7')).toMatchObject({
      kind: 'ok', statusId: '7', shell: { instance: AUTHOR, source: 'path' }, own: { instance: HOME, statusId: '99' },
    })
    expect(asked()).toEqual([`${HOME}/99`, `${AUTHOR}/7`])
  })

  it.each([
    ['another name', 'mallory@b.example.com'],
    ['the same name on another server', 'carol@evil.example.com'],
    ['the same name, local to the cookie\'s server', 'carol'],
  ])('the cookie\'s server has the id, for %s: not shown', async (_, acct) => {
    vi.mocked(getInstance).mockResolvedValue(HOME)
    posts[`${HOME}/99`] = post('99', acct)
    posts[`${AUTHOR}/7`] = post('7', 'carol')
    const data = await load(HANDLE, '99', '7')
    expect(data).toMatchObject({ kind: 'ok', focused: { account: { acct: 'carol' } }, statusId: '7' })
    // That server has answered: the reader's token would get the same post.
    expect('own' in data).toBe(false)
    delete posts[`${AUTHOR}/7`]
    const none = await load(HANDLE, '99', '7')
    expect(none.kind).toBe('error')
    expect(none).not.toHaveProperty('own')
    expect(none).not.toHaveProperty('retry')
  })

  it('an origin post by another author is an error, with nothing of the post', async () => {
    for (const acct of ['mallory', 'carol@other.example.com']) {
      posts[`${AUTHOR}/7`] = post('7', acct, 'forged words')
      const data = await load(HANDLE, '99', '7')
      expect(data).toMatchObject({ kind: 'error', origin: '7' })
      expect(JSON.stringify(data)).not.toContain('forged words')
    }
  })

  it.each([['letters', '7x'], ['a path', '../7'], ['an address', 'https://evil.example/7'], ['two of them', ['7', '8']], ['empty', '']])(
    'an origin that is not digits (%s) is not used', async (_, origin) => {
      const data = await load(HANDLE, '99', origin)
      expect(asked()).toEqual([`${AUTHOR}/99`])
      expect(data).toMatchObject({ kind: 'error', origin: null })
    })

  it('a refused read is an error that still knows the origin id', async () => {
    vi.mocked(fetchStatus).mockRejectedValue(new UpstreamError(401, null, 'x'))
    expect(await load(HANDLE, '99', '7')).toMatchObject({
      kind: 'error', statusId: '7', origin: '7', shell: { instance: AUTHOR, source: 'path' },
    })
  })

  it('both servers fail: the browser may ask the cookie\'s server with the reader\'s token', async () => {
    vi.mocked(getInstance).mockResolvedValue(HOME)
    expect(await load(HANDLE, '99', '7')).toMatchObject({
      kind: 'error', statusId: '99', shell: { instance: HOME, source: 'cookie' }, retry: true,
    })
  })

  // #407: a slow home server does not hold back the public copy.
  describe('the cookie\'s server is slow', () => {
    const PUBLIC = { kind: 'ok', statusId: '7', shell: { instance: AUTHOR, source: 'path' } }
    const OWN = { kind: 'ok', statusId: '99', shell: { instance: HOME, source: 'cookie' } }
    let held: Record<string, { ok: (p: ReturnType<typeof post>) => void; fail: (e: Error) => void }>
    beforeEach(() => {
      vi.useFakeTimers()
      held = {}
      vi.mocked(getInstance).mockResolvedValue(HOME)
      vi.mocked(fetchStatus).mockImplementation((id, { instance }) =>
        new Promise((ok, fail) => { held[`${instance}/${id}`] = { ok, fail } }))
    })
    afterEach(() => { vi.useRealTimers() })

    /** Starts a page read, up to just before the wait ends. */
    async function start() {
      await import('../@[handle]/[statusId].js')
      const read = { data: undefined as Awaited<ReturnType<typeof load>> | undefined, done: Promise.resolve() }
      read.done = load(HANDLE, '99', '7').then((d) => { read.data = d })
      await vi.advanceTimersByTimeAsync(FIRST_SERVER_MS - 1)
      expect(asked()).toEqual([`${HOME}/99`])
      return read
    }
    const home = () => held[`${HOME}/99`]!
    const author = () => held[`${AUTHOR}/7`]!

    it('the public copy shows without its answer, with where the reader\'s own may be', async () => {
      const read = await start()
      await vi.advanceTimersByTimeAsync(1)
      author().ok(post('7', 'carol'))
      await read.done
      expect(read.data).toMatchObject({ ...PUBLIC, own: { instance: HOME, statusId: '99' } })
      // A late failure is nobody's: it must not end the process.
      home().fail(new Error('timeout'))
      await vi.advanceTimersByTimeAsync(0)
    })

    it('its answer in time wins, and no other server is asked', async () => {
      const read = await start()
      home().ok(post('99', HANDLE))
      await vi.advanceTimersByTimeAsync(10)
      await read.done
      expect(read.data).toMatchObject(OWN)
      expect(asked()).toEqual([`${HOME}/99`])
    })

    it('its late answer still wins while the author\'s server has not answered', async () => {
      const read = await start()
      await vi.advanceTimersByTimeAsync(1)
      home().ok(post('99', HANDLE))
      await read.done
      expect(read.data).toMatchObject(OWN)
      expect(read.data).not.toHaveProperty('own')
    })

    it('a post in time with slow replies is not left for the other server', async () => {
      let reply!: (c: Ctx) => void
      vi.mocked(fetchThreadContext).mockReturnValueOnce(new Promise((r) => { reply = r }))
      const read = await start()
      home().ok(post('99', HANDLE))
      await vi.advanceTimersByTimeAsync(1_000)
      expect(asked()).toEqual([`${HOME}/99`])
      reply(EMPTY)
      await read.done
      expect(read.data).toMatchObject(OWN)
    })

    it('an early failure does not wait', async () => {
      const read = await start()
      home().fail(new UpstreamError(404, null, 'x'))
      await vi.advanceTimersByTimeAsync(0)
      author().ok(post('7', 'carol'))
      await read.done
      expect(read.data).toMatchObject(PUBLIC)
    })

    it.each([['its server', () => home, () => author], ['the author\'s server', () => author, () => home]])(
      'a post by another author from %s never shows, whichever is first', async (_, wrong, right) => {
        const read = await start()
        await vi.advanceTimersByTimeAsync(1)
        wrong()().ok(post('1', 'mallory@evil.example.com', 'forged words'))
        await vi.advanceTimersByTimeAsync(0)
        expect(read.data).toBeUndefined()
        const own = right() === home
        right()().ok(own ? post('99', HANDLE) : post('7', 'carol'))
        await read.done
        expect(read.data).toMatchObject(own ? OWN : PUBLIC)
        // The cookie's server has answered: the reader's token gets the same.
        expect(read.data).not.toHaveProperty('own')
        expect(JSON.stringify(read.data)).not.toContain('forged words')
      })

    it('the author\'s server fails first: the page waits for the cookie\'s server', async () => {
      const read = await start()
      await vi.advanceTimersByTimeAsync(1)
      author().fail(new UpstreamError(404, null, 'x'))
      await vi.advanceTimersByTimeAsync(2_000)
      expect(read.data).toBeUndefined()
      home().fail(new Error('timeout'))
      await read.done
      expect(read.data).toMatchObject({ kind: 'error', statusId: '99', shell: { instance: HOME }, origin: '7', retry: true })
    })
  })

  it('a bare handle is local to the cookie\'s server', async () => {
    vi.mocked(getInstance).mockResolvedValue(HOME)
    posts[`${HOME}/99`] = post('99', 'carol')
    expect(await load('carol', '99')).toMatchObject({ kind: 'ok' })
    posts[`${HOME}/99`] = post('99', HANDLE)
    expect(await load('carol', '99')).toMatchObject({ kind: 'error' })
  })

  // A crawler may drop a page after a wrong 404 (`missing`).
  describe('missing: only when every server that was asked said so', () => {
    const missing = async (home: unknown, author: unknown) => {
      vi.mocked(fetchStatus).mockClear()
      vi.mocked(getInstance).mockResolvedValue(HOME)
      vi.mocked(fetchStatus).mockImplementation(async (_id, { instance }) => {
        const answer = instance === HOME ? home : author
        if (answer instanceof Error) throw answer
        return answer as Awaited<ReturnType<typeof fetchStatus>>
      })
      const result = await load(HANDLE, '7')
      expect(result.kind).toBe('error')
      expect(asked()).toHaveLength(2)
      return (result as { missing?: boolean }).missing === true
    }
    const gone = new UpstreamError(404, null, 'x')

    it('both say 404 or 410', async () => {
      expect(await missing(gone, new UpstreamError(410, null, 'x'))).toBe(true)
    })

    it.each([
      ['a timeout', new Error('timeout')],
      ['a refusal', new UpstreamError(401, null, 'x')],
      ['a limit', new UpstreamError(429, null, 'x')],
      ['a server error', new UpstreamError(500, null, 'x')],
      ['a malformed answer', {}],
      ['a post by another author', post('7', 'mallory@other.example.com')],
    ])('%s from one of them is not a missing post', async (_name, other) => {
      expect(await missing(other, gone)).toBe(false)
      expect(await missing(gone, other)).toBe(false)
    })
  })

  it('a host that cannot be a public server is never asked', async () => {
    for (const host of ['localhost', '127.0.0.1', 'intranet']) {
      expect(await load(`carol@${host}`, '99', '7')).toMatchObject({ kind: 'error', message: 'Not a server name.' })
    }
    expect(fetchStatus).not.toHaveBeenCalled()
  })

  it('an answer that is not a post is an error', async () => {
    vi.mocked(fetchStatus).mockResolvedValue({ hello: 1 } as never)
    expect(await load(HANDLE, '99', '7')).toMatchObject({ kind: 'error' })
  })

  // Percent-encoded forms arrive here decoded once.
  it.each([
    `carol@mastodon.social@${AUTHOR}`, `@carol@mastodon.social@${AUTHOR}`, `carol@${AUTHOR}/@mastodon.social`,
    `carol@${AUTHOR}%2F@mastodon.social`, `carol@${AUTHOR}%252F@mastodon.social`, `carol@mastodon.social%40${AUTHOR}`,
    `carol@${AUTHOR}?x`, `carol@${AUTHOR}#x`, `carol@${AUTHOR}\\x`, `carol@${AUTHOR}:443`, 'carol@', '@@carol',
  ])('an address with a handle that is not one is a 404 with no request, cookie or not: %s', async (handle) => {
    vi.mocked(fetchStatus).mockResolvedValue(post('7', 'carol'))
    for (const cookie of [undefined, HOME]) {
      vi.mocked(getInstance).mockResolvedValue(cookie)
      vi.mocked(setResponseStatus).mockClear()
      expect(await load(handle, '7')).toMatchObject({ kind: 'error', message: 'Not a server name.' })
      expect(setResponseStatus).toHaveBeenCalledWith(expect.anything(), 404)
    }
    expect(fetchStatus).not.toHaveBeenCalled()
  })

  it('a dot at the end of the host changes nothing', async () => {
    posts[`${AUTHOR}/7`] = post('7', 'carol')
    expect(await load(`${HANDLE}.`, '99', '7')).toMatchObject({ kind: 'ok', statusId: '7' })
  })

  it.each([['an empty object', {}], ['null', null], ['a list', []], ['text lists', { ancestors: 'a', descendants: 'b' }],
    ['half of one', { ancestors: [] }]])('a context that is %s: the post, and the replies failed', async (_, context) => {
    posts[`${AUTHOR}/7`] = post('7', 'carol')
    vi.mocked(fetchThreadContext).mockResolvedValue(context as never)
    expect(await load(HANDLE, '99', '7')).toMatchObject({
      kind: 'ok', focused: { id: '7' }, ancestors: [], descendants: [], contextFailed: true,
    })
  })

  it('one bad reply is left out, and the others stay', async () => {
    posts[`${AUTHOR}/7`] = post('7', 'carol')
    vi.mocked(fetchThreadContext).mockResolvedValue({
      ancestors: [null, post('5', 'x')], descendants: [{ id: '8' }, 'x', post('9', 'x'), { ...post('10', 'x'), account: null }],
    } as never)
    const data = await load(HANDLE, '99', '7')
    if (data.kind !== 'ok') throw new Error('expected ok')
    expect([...data.ancestors, ...data.descendants].map((s) => s.id)).toEqual(['5', '9'])
    expect(data).not.toHaveProperty('contextFailed')
  })

  it('a post that lacks what a card needs is an error', async () => {
    for (const over of [{ createdAt: 1 }, { mediaAttachments: 'x' }, { mentions: [null] }, { poll: {} }, { quote: { quotedStatus: {} } }, { id: 7 }]) {
      posts[`${AUTHOR}/7`] = { ...post('7', 'carol'), ...over } as never
      expect(await load(HANDLE, '99', '7'), JSON.stringify(over)).toMatchObject({ kind: 'error' })
    }
  })

  it('a boost is not the post: its card would show another author\'s', async () => {
    posts[`${AUTHOR}/7`] = { ...post('7', 'carol'), reblog: post('6', 'mallory', 'forged words') } as never
    const data = await load(HANDLE, '99', '7')
    expect(data.kind).toBe('error')
    expect(JSON.stringify(data)).not.toContain('forged words')
  })
})
