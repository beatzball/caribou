import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mastodonTimelineOrder, type CaribouClient, type Status, type TimelinePage } from '@beatzball/caribou-mastodon-client'
import { statusCache } from '../caches.js'
import { createTimelineStore, TIMELINE_POLL_EMPTY_LIMIT, TIMELINE_POLL_MAX_PAGES, TIMELINE_POLL_PAGE } from '../timeline-store.js'

// #349: more than one page of posts arrives between two checks. The fake
// answers as Mastodon does: `since_id` gives the newest page above the id,
// `min_id` the page just above it, both newest first.

type Params = { sinceId?: string; minId?: string; cursor?: string; limit?: number }

const st = (n: number) => ({ id: String(n), content: `<p>${n}</p>`, account: { id: 'a1' } }) as unknown as Status
const range = (from: number, to: number) => {
  const out: string[] = []
  for (let n = from; n >= to; n--) out.push(String(n))
  return out
}

function server(top: number) {
  const state = { top, hidden: new Set<number>() }
  const fetchTimeline = vi.fn(async (_kind: unknown, p: Params = {}): Promise<TimelinePage> => {
    const limit = p.limit ?? 20
    const all = range(state.top, 1).map(Number)
      .filter((n) => (!p.cursor || n < Number(p.cursor))
        && (!p.sinceId || n > Number(p.sinceId)) && (!p.minId || n > Number(p.minId)))
    const ids = (p.minId ? all.slice(-limit) : all.slice(0, limit)).filter((n) => !state.hidden.has(n))
    return Object.assign(ids.map(st), { nextCursor: ids.length ? String(ids.at(-1)) : null })
  })
  const client = { timelineOrder: mastodonTimelineOrder, fetchTimeline } as unknown as CaribouClient
  return { state, client, fetchTimeline }
}

async function opened(top = 20) {
  const s = server(top)
  const store = createTimelineStore('home', { clientSource: () => s.client })
  await store.load()
  s.fetchTimeline.mockClear()
  const toEnd = async () => { while (store.hasMore.value) await store.loadMore() }
  return { ...s, store, toEnd }
}

const CAP = TIMELINE_POLL_MAX_PAGES * TIMELINE_POLL_PAGE

beforeEach(() => { statusCache.value = new Map() })

describe('a check when more than one page of posts arrived', () => {
  it('shows all 60 posts that arrived between two checks', async () => {
    const { state, store, toEnd } = await opened(20)
    state.top = 80
    await store.poll()
    expect(store.gap.value).toBe(false)
    expect(store.newPostsCount.value).toBe(60)
    store.applyNewPosts()
    await store.poll()
    store.applyNewPosts()
    await toEnd()
    expect(store.statusIds.value).toEqual(range(80, 1))
  })

  it('asks once when nothing is new, and once when a short page is', async () => {
    const { state, store, fetchTimeline } = await opened(20)
    await store.poll()
    expect(fetchTimeline.mock.calls.map((c) => c[1])).toEqual([{ minId: '20', limit: TIMELINE_POLL_PAGE }])
    state.top = 23
    await store.poll()
    expect(fetchTimeline).toHaveBeenCalledTimes(2)
    expect(store.newPostsCount.value).toBe(3)
  })

  it('a page the server shortened leaves no hole: the next check goes on from it', async () => {
    const { state, store } = await opened(20)
    state.top = 90
    state.hidden.add(30)
    await store.poll()
    await store.poll()
    expect(store.newPosts.value.map((s) => s.id)).toEqual(range(90, 21).filter((id) => id !== '30'))
  })

  it('stops when a server ignores min_id and answers with known posts', async () => {
    const s = server(100)
    const ignoring = vi.fn((kind: unknown, p: Params = {}) => s.fetchTimeline(kind, { ...p, minId: undefined }))
    const client = { ...s.client, fetchTimeline: ignoring } as unknown as CaribouClient
    const store = createTimelineStore('home', { clientSource: () => client })
    await store.load()
    ignoring.mockClear()
    await store.poll()
    expect(ignoring).toHaveBeenCalledTimes(1)
    expect(store.newPostsCount.value).toBe(0)
  })

  it('a later page that fails buffers nothing, and the next check gets them all', async () => {
    const { state, store, fetchTimeline } = await opened(20)
    state.top = 80
    const real = fetchTimeline.getMockImplementation()!
    fetchTimeline.mockImplementationOnce(real).mockImplementationOnce(async () => { throw new Error('offline') })
    await store.poll()
    expect(store.newPostsCount.value).toBe(0)
    expect(store.failedOp.value).toBe('poll')
    await store.retry()
    expect(store.newPostsCount.value).toBe(60)
    expect(store.error.value).toBeNull()
  })
})

// #393: servers that are not standard Mastodon.
describe.each([
  ['ignores min_id', (p: Params) => ({ ...p, minId: undefined })],
  ['answers min_id like since_id', (p: Params) => ({ ...p, minId: undefined, sinceId: p.minId })],
])('a server that %s', (_name, change) => {
  async function odd() {
    const s = server(20)
    const fetchTimeline = vi.fn((kind: unknown, p: Params = {}) => s.fetchTimeline(kind, change(p)))
    const client = { ...s.client, fetchTimeline } as unknown as CaribouClient
    const store = createTimelineStore('home', { clientSource: () => client })
    await store.load()
    const toEnd = async () => { while (store.hasMore.value) await store.loadMore() }
    return { state: s.state, store, toEnd }
  }

  it('60 new posts are a gap, and no post is lost', async () => {
    const { state, store, toEnd } = await odd()
    state.top = 80
    await store.poll()
    expect(store.gap.value).toBe(true)
    expect(store.newPosts.value.map((s) => s.id)).toEqual(range(80, 41))
    store.applyNewPosts()
    await toEnd()
    expect(store.statusIds.value).toEqual(range(80, 1))
  })

  it('a first page one hidden post short is a gap too, and no other post is lost', async () => {
    const { state, store, toEnd } = await odd()
    state.top = 80
    state.hidden.add(60)
    await store.poll()
    expect(store.gap.value).toBe(true)
    store.applyNewPosts()
    await toEnd()
    expect(store.statusIds.value).toEqual(range(80, 1).filter((id) => id !== '60'))
  })

  it.each([5, TIMELINE_POLL_PAGE])('%i new posts are no gap', async (count) => {
    const { state, store } = await odd()
    state.top = 20 + count
    await store.poll()
    expect(store.gap.value).toBe(false)
    expect(store.newPosts.value.map((s) => s.id)).toEqual(range(state.top, 21))
  })
})

describe('pages the server emptied after the limit', () => {
  const polls = async (store: { poll(): Promise<void> }, n: number) => {
    for (let i = 0; i < n; i++) await store.poll()
  }

  it('do not stop the checks for good: the newest page is read now and then', async () => {
    const { state, store } = await opened(20)
    state.top = 70
    for (let n = 21; n <= 60; n++) state.hidden.add(n)
    await polls(store, TIMELINE_POLL_EMPTY_LIMIT - 1)
    expect(store.newPostsCount.value).toBe(0)
    await store.poll()
    expect(store.newPosts.value.map((s) => s.id)).toEqual(range(70, 61))
    expect(store.gap.value).toBe(true)
  })

  it('a newest-page read that fails is tried again on Retry', async () => {
    const { state, store, fetchTimeline } = await opened(20)
    state.top = 70
    for (let n = 21; n <= 60; n++) state.hidden.add(n)
    await polls(store, TIMELINE_POLL_EMPTY_LIMIT - 1)
    const real = fetchTimeline.getMockImplementation()!
    fetchTimeline.mockImplementationOnce(real).mockImplementationOnce(async () => { throw new Error('offline') })
    await store.poll()
    expect(store.failedOp.value).toBe('poll')
    await store.retry()
    expect(store.error.value).toBeNull()
    expect(store.newPosts.value.map((s) => s.id)).toEqual(range(70, 61))
  })

  it('a quiet timeline asks once more only now and then, and shows nothing', async () => {
    const { store, fetchTimeline } = await opened(20)
    await polls(store, TIMELINE_POLL_EMPTY_LIMIT)
    expect(fetchTimeline).toHaveBeenCalledTimes(TIMELINE_POLL_EMPTY_LIMIT + 1)
    expect(store.newPostsCount.value).toBe(0)
    expect(store.gap.value).toBe(false)
  })
})

describe('a check that reaches its page cap', () => {
  it('has no gap when the newest page meets what it read', async () => {
    const { state, store } = await opened(20)
    state.top = 20 + CAP + 10
    await store.poll()
    expect(store.gap.value).toBe(false)
    expect(store.newPosts.value.map((s) => s.id)).toEqual(range(state.top, 21))
  })

  it('is a gap when it does not; applying starts the list at the newest page', async () => {
    const { state, store, toEnd } = await opened(20)
    state.top = 20 + CAP + 200
    await store.poll()
    expect(store.gap.value).toBe(true)
    expect(store.newPosts.value.map((s) => s.id)).toEqual(range(state.top, state.top - TIMELINE_POLL_PAGE + 1))
    expect(store.statusIds.value).toEqual(range(20, 1))
    store.applyNewPosts()
    expect(store.gap.value).toBe(false)
    expect(store.newPostsCount.value).toBe(0)
    await toEnd()
    expect(store.statusIds.value).toEqual(range(state.top, 1))
  })

  it('a check after the gap adds to it, and the list still has every post once', async () => {
    const { state, store, toEnd } = await opened(20)
    state.top = 500
    await store.poll()
    state.top = 560
    await store.poll()
    expect(store.gap.value).toBe(true)
    expect(store.newPosts.value.map((s) => s.id)).toEqual(range(560, 461))
    store.applyNewPosts()
    await toEnd()
    expect(store.statusIds.value).toEqual(range(560, 1))
  })
})

// `/local` and `/public` also take the first page the server read.
describe('page data for a kept list', () => {
  const page = (from: number, to: number) => range(from, to).map((id) => st(Number(id)))

  it('that does not meet the newest known post is a gap', async () => {
    const { state, store, toEnd } = await opened(20)
    state.top = 80
    store.offer(page(80, 61), '61')
    expect(store.gap.value).toBe(true)
    await store.poll()
    expect(store.newPosts.value.map((s) => s.id)).toEqual(range(80, 61))
    store.applyNewPosts()
    await toEnd()
    expect(store.statusIds.value).toEqual(range(80, 1))
  })

  it('that only meets the buffer is no gap', async () => {
    const { state, store } = await opened(20)
    state.top = 40
    await store.poll()
    store.offer(page(50, 31), '31')
    expect(store.gap.value).toBe(false)
    expect(store.newPosts.value.map((s) => s.id)).toEqual(range(50, 21))
  })

  it('older than a gap answer adds nothing under it', async () => {
    const { store } = await opened(20)
    store.offer(page(100, 81), '81')
    store.offer(page(90, 71), '71')
    expect(store.newPosts.value.map((s) => s.id)).toEqual(range(100, 81))
  })

  it('that makes a gap while a check is out keeps the check\'s older posts out', async () => {
    const { state, store, toEnd } = await opened(20)
    state.top = 30
    const check = store.poll()
    state.top = 80
    store.offer(page(80, 61), '61')
    await check
    expect(store.newPosts.value.map((s) => s.id)).toEqual(range(80, 61))
    store.applyNewPosts()
    await toEnd()
    expect(store.statusIds.value).toEqual(range(80, 1))
  })
})
