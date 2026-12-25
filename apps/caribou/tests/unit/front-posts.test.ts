// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Status } from '@beatzball/caribou-mastodon-client'
import type { FrontPost } from '../../components/_front-post.js'
import { frontPageServer, frontPageServerWarning } from '../../server/lib/front-page-server.js'
import type * as Sanitize from '../../server/lib/sanitize.js'
import { plainText } from '../../server/lib/sanitize.js'

const popular = vi.fn<(o: { instance: string }) => Promise<Status[]>>()
const discover = vi.fn<() => Promise<Status[]>>()
vi.mock('../../server/lib/mastodon-public.js', () => ({ fetchPopularStatuses: popular }))
vi.mock('../../server/lib/bluesky-public.js', async (original) => ({ ...await original<object>(), fetchDiscoverFeed: discover }))
const clean = vi.hoisted(() => vi.fn())
vi.mock('../../server/lib/sanitize.js', async (original) => {
  const real = await original<typeof Sanitize>()
  return { ...real, sanitize: clean.mockImplementation(real.sanitize) }
})

function masto(n: number, over: Record<string, unknown> = {}, account: Record<string, unknown> = {}): Status {
  return {
    id: `${n}`, url: `https://home.zz/@m${n}/${n}`, createdAt: '2026-01-02T03:04:05.000Z', content: `<p>masto ${n}</p>`,
    visibility: 'public', sensitive: false, spoilerText: '', mediaAttachments: [], emojis: [], reblog: null, inReplyToId: null,
    account: { id: `a${n}`, username: `m${n}`, acct: `m${n}`, displayName: `M ${n}`, avatar: '', avatarStatic: '', emojis: [], discoverable: true, noindex: false, indexable: true, ...account },
    ...over,
  } as unknown as Status
}
function bsky(n: number, over: Record<string, unknown> = {}, account: Record<string, unknown> = {}): Status {
  const did = `did:plc:b${n}`
  return masto(n, {
    id: `at://${did}/app.bsky.feed.post/r${n}`, url: null, content: `<p>bsky ${n}</p>`,
    bluesky: { uri: `at://${did}/app.bsky.feed.post/r${n}`, labels: [] }, ...over,
  }, { id: did, username: `b${n}.example.com`, acct: `b${n}.example.com`, discoverable: undefined, noindex: undefined, indexable: undefined, bluesky: { did, handleInvalid: false, labels: [] }, ...account })
}
const many = (make: (n: number) => Status) => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => make(n))

async function load(server = 'home.zz') {
  vi.resetModules()
  vi.stubEnv('FRONT_PAGE_SERVER', server)
  return { ...await import('../../server/lib/front-lists.js'), ...await import('../../server/lib/front-posts.js') }
}

/** What a page shows once the lists that the first call asked for are loaded. */
async function shown(server?: string) {
  const { frontPosts } = await load(server)
  expect(frontPosts()).toEqual({ posts: [], server: '' })
  await vi.dynamicImportSettled()
  await new Promise((r) => setTimeout(r))
  return frontPosts()
}

beforeEach(() => { popular.mockReset().mockResolvedValue([]); discover.mockReset().mockResolvedValue([]) })
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers() })

describe('frontPosts', () => {
  it('mixes three and three, and names the server', async () => {
    popular.mockResolvedValue(many(masto))
    discover.mockResolvedValue(many(bsky))
    const { posts, server } = await shown()
    expect(posts.map((p) => p.text)).toEqual(['masto 1', 'bsky 1', 'masto 2', 'bsky 2', 'masto 3', 'bsky 3'])
    expect(server).toBe('home.zz')
    expect(posts[0]).toMatchObject({ href: '/@m1@home.zz/1', acct: 'm1@home.zz', network: 'mastodon' })
    expect(posts[1]).toMatchObject({ href: '/@b1.example.com/r1', acct: 'b1.example.com', network: 'bluesky' })
  })

  it('cleans the HTML of a Mastodon post once, and not that of Bluesky, which is clean already', async () => {
    popular.mockResolvedValue([masto(1, { content: '<script>x()</script><p>masto</p>' })])
    discover.mockResolvedValue([bsky(1)])
    clean.mockClear()
    expect((await shown()).posts.map((p) => p.text)).toEqual(['masto', 'bsky 1'])
    expect(clean.mock.calls).toEqual([['<script>x()</script><p>masto</p>']])
  })

  it('without the setting: six from Bluesky, and no request to a Mastodon server', async () => {
    discover.mockResolvedValue(many(bsky))
    const { posts, server } = await shown('')
    expect(posts).toHaveLength(6)
    expect(server).toBe('')
    expect(popular).not.toHaveBeenCalled()
  })

  it('a short or failed list is filled up from the other; both failed is empty', async () => {
    popular.mockResolvedValue([masto(1)])
    discover.mockResolvedValue(many(bsky))
    expect((await shown()).posts.map((p) => p.network)).toEqual(['mastodon', ...Array(5).fill('bluesky')])
    popular.mockRejectedValue(new Error('down'))
    expect(await shown()).toMatchObject({ posts: { length: 6 }, server: '' })
    discover.mockRejectedValue(new Error('down'))
    expect(await shown()).toEqual({ posts: [], server: '' })
  })

  it('an answer that is not a list of posts is empty', async () => {
    popular.mockResolvedValue({ error: 'x' } as unknown as Status[])
    discover.mockResolvedValue([null, { id: 1 }] as unknown as Status[])
    expect((await shown()).posts).toEqual([])
  })

  const ODD = { toString: null }
  it.each<[string, Record<string, unknown>, Record<string, unknown>]>([
    ['a name', {}, { displayName: ODD }],
    ['a user name with no name', {}, { displayName: '', username: ODD }],
    ['an emoji of the name', {}, { emojis: [{ shortcode: ODD }] }],
    ['the alt text of a picture', { mediaAttachments: [{ type: 'image', previewUrl: 'https://cdn.example/1.jpg', description: ODD, meta: { small: { width: 4, height: 2 } } }] }, {}],
    ['the size of a picture', { mediaAttachments: [{ type: 'image', previewUrl: 'https://cdn.example/1.jpg', meta: { small: { width: ODD, height: 2 } } }] }, {}],
    ['the text', { content: ODD }, {}],
    ['the address', { url: ODD }, { acct: 'm1@else.example' }],
  ])('%s that is not text drops only that post', async (_name, over, account) => {
    popular.mockResolvedValue([masto(1, over, account), null as unknown as Status, masto(2)])
    expect((await shown()).posts.map((p) => p.text)).toEqual(['masto 2'])
  })

  it('a source that never answers: the call answers at once, with the other list', async () => {
    popular.mockResolvedValue([masto(1)])
    discover.mockReturnValue(new Promise(() => {}))
    expect(await shown()).toMatchObject({ posts: [{ text: 'masto 1' }], server: 'home.zz' })
  })

  const label = [{ val: 'spam' }]
  it.each<[string, Status]>([
    ['a content warning', masto(1, { spoilerText: 'food' })],
    ['sensitive', masto(1, { sensitive: true })],
    ['not public', masto(1, { visibility: 'unlisted' })],
    ['a reply', masto(1, { inReplyToId: '9' })],
    ['a boost', masto(1, { reblog: masto(2) })],
    ['noindex', masto(1, {}, { noindex: true })],
    ['not indexable', masto(1, {}, { indexable: false })],
    ['not discoverable', masto(1, {}, { discoverable: false })],
    ['limited', masto(1, {}, { limited: true })],
    ['a labeled post', bsky(1, { bluesky: { uri: 'at://did:plc:b1/app.bsky.feed.post/r1', labels: label } })],
    ['a labeled author', bsky(1, {}, { bluesky: { did: 'did:plc:b1', labels: label } })],
    ['an author hidden signed out', bsky(1, {}, { bluesky: { did: 'did:plc:b1', labels: [{ val: '!no-unauthenticated' }] } })],
    ['a quote that is not shown', bsky(1, { quote: { state: 'unauthorized', quotedStatus: null } })],
    ['a quote with a warning', masto(1, { quote: { state: 'accepted', quotedStatus: masto(2, { sensitive: true }) } })],
  ])('leaves out: %s', async (_name, post) => {
    const { fitForAll } = await load()
    expect(fitForAll(post)).toBe(false)
  })

  it('keeps a plain post, and one that quotes a plain reply', async () => {
    const { fitForAll } = await load()
    expect(fitForAll(masto(1))).toBe(true)
    expect(fitForAll(bsky(1))).toBe(true)
    expect(fitForAll(masto(1, { quote: { state: 'accepted', quotedStatus: masto(2, { inReplyToId: '5' }) } }))).toBe(true)
  })

  it('one post per author; none that Caribou cannot open; only https pictures with a size', async () => {
    const image = { type: 'image', previewUrl: 'https://cdn.example/1.jpg', description: 'A hill', meta: { small: { width: 40, height: 20 } } }
    popular.mockResolvedValue([
      masto(1, { mediaAttachments: [image, image] }), masto(1, { id: '7' }),
      masto(2, { url: 'https://else.example/notes/abc' }, { acct: 'm2@else.example' }),
      masto(3, { url: 'https://else.example/@m3/33' }, { acct: 'm3@else.example', avatarStatic: 'javascript:x' }),
      masto(4, { mediaAttachments: [{ ...image, meta: {} }] }),
    ])
    const { posts } = await shown()
    expect(posts.map((p) => p.href)).toEqual(['/@m1@home.zz/1', '/@m3@else.example/3?origin=33', '/@m4@home.zz/4'])
    expect(posts[0]).toMatchObject({ image: { src: 'https://cdn.example/1.jpg', alt: 'A hill', width: 40, height: 20 }, more: '1 more in the post' })
    expect(posts[1]!.avatar).toBe('')
    expect(posts[2]).toMatchObject({ image: null, more: 'Media in the post' })
  })
})

describe('sharedList', () => {
  it('answers at once; one request at a time; a late answer is for the next visitor', async () => {
    const { sharedList } = await load()
    let answer!: (v: number[]) => void
    const ask = vi.fn(() => new Promise<number[]>((r) => { answer = r }))
    const get = sharedList(ask)
    expect([get(), get()]).toEqual([[], []])
    answer([1])
    await new Promise((r) => setTimeout(r))
    expect(get()).toEqual([1])
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('shows the old list for an hour while no new one comes, and rests after a failure', async () => {
    const { sharedList, FRESH_MS, KEEP_MS, REST_MS } = await load()
    vi.useFakeTimers()
    const later = (ms: number) => vi.advanceTimersByTimeAsync(ms)
    const ask = vi.fn(async () => [1])
    const get = sharedList(ask)
    get()
    await later(FRESH_MS - 1)
    expect(get()).toEqual([1])
    expect(ask).toHaveBeenCalledTimes(1)
    await later(1)
    ask.mockRejectedValue(new Error('down'))
    expect(get()).toEqual([1])
    await later(0)
    expect(get()).toEqual([1])
    expect(ask).toHaveBeenCalledTimes(2)
    await later(REST_MS)
    expect(get()).toEqual([1])
    expect(ask).toHaveBeenCalledTimes(3)
    expect(KEEP_MS).toBe(3_600_000)
    await later(KEEP_MS - FRESH_MS - REST_MS - 1)
    expect(get()).toEqual([1])
    await later(1)
    expect(get()).toEqual([])
    ask.mockResolvedValue([2])
    await later(REST_MS)
    get()
    await later(0)
    expect(get()).toEqual([2])
  })
})

describe('mix', () => {
  it.each([[6, 6], [2, 6], [6, 1], [0, 6], [1, 2], [0, 0]])('%i and %i', async (a, b) => {
    const { mix } = await load()
    const list = (n: number, network: string) => Array.from({ length: n }, () => ({ network }) as FrontPost)
    const out = mix(list(a, 'mastodon'), list(b, 'bluesky'))
    expect(out).toHaveLength(Math.min(6, a + b))
    expect(out.filter((p) => p.network === 'mastodon')).toHaveLength(Math.min(a, Math.max(3, 6 - b)))
  })
})

describe('FRONT_PAGE_SERVER', () => {
  it.each([[undefined, null, false], ['', null, false], ['  ', null, false], [' Home.zz. ', 'home.zz', false], ['home.example', null, true], ['Home.zz', 'home.zz', false],
    ['https://home.zz', null, true], ['127.0.0.1', null, true], ['localhost', null, true], ['home.zz:81', null, true]])(
    '%j is %j', (value, server, warns) => {
      const env = { FRONT_PAGE_SERVER: value }
      expect(frontPageServer(env)).toBe(server)
      expect(frontPageServerWarning(env) !== null).toBe(warns)
    })
})

describe('plainText', () => {
  it('keeps the words and the breaks, and no markup', () => {
    expect(plainText('<p>One &amp; <b>two</b><br>three</p><p>four &lt;b&gt;</p>')).toBe('One & two\nthree\n\nfour <b>')
    expect(plainText('<p><a href="https://a.example/long"><span class="invisible">https://</span><span class="ellipsis">a.example/lo</span><span class="invisible">ng</span></a></p>')).toBe('a.example/lo…')
  })
})
