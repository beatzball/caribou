import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { activeUserKey, users } from '@beatzball/caribou-state'
import { toUserKey } from '@beatzball/caribou-auth'
import type { CaribouTimeline } from '../../components/caribou-timeline.js'
import { RefusedFeed } from '../../components/_refused-feed.js'
import type { LitroPage } from '@beatzball/litro/runtime'
import { fetchPublicTimeline, fetchTagTimeline } from '../../server/lib/mastodon-public.js'
import { UpstreamError } from '../../server/lib/upstream-cache.js'
import { pageData as localData } from '../../pages/local.js'
import { pageData as publicData } from '../../pages/public.js'
import { pageData as tagData } from '../../pages/tags/[tag].js'

// #352: a server that gives its feeds only to a request with a token (app
// README, "A feed that needs a sign-in").

vi.mock('../../server/lib/resolve-instance.js', () => ({
  resolveInstanceForRoute: async () => ({ instance: 'refuses.example', source: 'cookie' }),
}))
vi.mock('../../server/lib/mastodon-public.js', () => ({ fetchPublicTimeline: vi.fn(), fetchTagTimeline: vi.fn() }))
vi.mock('../../server/lib/storage.js', () => ({ getStorage: () => ({ getItem: async () => null }) }))
vi.mock('h3', async (original) => ({
  ...(await original<object>()),
  getQuery: () => ({}),
  getRouterParams: () => ({ tag: 'cats' }),
}))

const shell = { instance: 'refuses.example', source: 'cookie' as const }
const PAGES = [
  { name: 'local', element: 'page-local', data: { kind: 'refused', shell }, run: localData.fetcher, timeline: { kind: 'local', tag: '' } },
  { name: 'public', element: 'page-public', data: { kind: 'refused', shell }, run: publicData.fetcher, timeline: { kind: 'public', tag: '' } },
  { name: 'tag', element: 'page-tags-tag', data: { kind: 'refused', shell, tag: 'cats' }, run: tagData.fetcher, timeline: { kind: 'hashtag', tag: 'cats' } },
]

function signIn(server: string) {
  const key = toUserKey('alice', server)
  users.value = new Map([[key, {
    userKey: key, server, token: 'TOKEN', vapidKey: '', createdAt: 1,
    account: { id: '1', username: 'alice', acct: 'alice', displayName: 'Alice', avatar: '', avatarStatic: '' },
  } as never]])
  activeUserKey.value = key
}

let asked: Array<{ url: string; auth: string | null }> = []

beforeEach(() => {
  asked = []
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init)
    asked.push({ url: req.url, auth: req.headers.get('authorization') })
    return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })
  }))
})
afterEach(() => {
  document.body.replaceChildren()
  activeUserKey.value = null
  users.value = new Map()
  vi.unstubAllGlobals()
})

describe.each(PAGES)('$name on a server that wants a token', ({ element, data, run, timeline }) => {
  const reject = (err: Error) => {
    vi.mocked(fetchPublicTimeline).mockRejectedValue(err)
    vi.mocked(fetchTagTimeline).mockRejectedValue(err)
  }

  function mount() {
    const el = document.createElement(element) as LitroPage
    el.serverData = data
    document.body.appendChild(el)
    const root = () => el.shadowRoot!
    const settle = async () => { while (!(await el.updateComplete)) { /* until no update is pending */ } }
    return { root, settle }
  }

  it('a 422 to a feed read is the refused kind; a 422 that is not marked as one is an error', async () => {
    reject(new UpstreamError(422, null, 'https://refuses.example', true))
    expect(await run({} as never)).toMatchObject({ kind: 'refused', shell })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    reject(new UpstreamError(422, null, 'https://refuses.example'))
    expect((await run({} as never)).kind).toBe('error')
  })

  it('signed out: "Loading…" first, then the server and a sign-in link, in one live region', async () => {
    let first: { text: string; busy: string | null; region: Element } | undefined
    const real = RefusedFeed.prototype.hostUpdated
    const spy = vi.spyOn(RefusedFeed.prototype, 'hostUpdated').mockImplementation(function (this: RefusedFeed) {
      const region = document.querySelector(element)!.shadowRoot!.querySelector('[role="status"]')!
      first ??= { text: region.textContent!, busy: region.getAttribute('aria-busy'), region }
      real.call(this)
    })
    const { root, settle } = mount()
    await settle()
    // What the first update drew, before the session was read.
    expect(first).toEqual({ text: 'Loading…', busy: 'true', region: expect.any(HTMLElement) as unknown })
    const region = first!.region
    expect(root().querySelector('[role="status"]')).toBe(region)
    expect(region!.getAttribute('aria-busy')).toBe('false')
    expect(region!.textContent).toContain('refuses.example shows this feed only to people who are signed in.')
    expect(region!.querySelector('litro-link')!.getAttribute('href')).toBe('/?add')
    expect(root().querySelector('caribou-timeline')).toBeNull()
    spy.mockRestore()
  })

  it('signed in: the timeline reads the feed from the account\'s server with its token', async () => {
    signIn('refuses.example')
    const { root, settle } = mount()
    await settle()
    const el = root().querySelector<CaribouTimeline>('caribou-timeline')!
    expect({ kind: el.kind, tag: el.tag }).toEqual(timeline)
    expect(el.initial).toBeNull()
    await vi.waitFor(() => expect(asked.some((a) => a.url.includes('/api/v1/timelines/'))).toBe(true))
    const feed = asked.find((a) => a.url.includes('/api/v1/timelines/'))!
    expect(new URL(feed.url).host).toBe('refuses.example')
    expect(feed.auth).toBe('Bearer TOKEN')
  })

  it('signed in on another server: that server is asked, and the shell names it', async () => {
    signIn('home.example')
    const { root, settle } = mount()
    await settle()
    expect(root().querySelector('caribou-app-shell')!.getAttribute('instance')).toBe('home.example')
    await vi.waitFor(() => expect(asked.some((a) => a.url.includes('/api/v1/timelines/'))).toBe(true))
    expect(asked.filter((a) => a.auth).map((a) => new URL(a.url).host)).not.toContain('refuses.example')
  })
})
