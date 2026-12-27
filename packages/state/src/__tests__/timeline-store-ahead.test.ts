import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effect } from '@preact/signals-core'
import { mastodonTimelineOrder, type CaribouClient, type Status } from '@beatzball/caribou-mastodon-client'
import { toUserKey } from '@beatzball/caribou-auth'
import { statusCache } from '../caches.js'
import { createTimelineStore } from '../timeline-store.js'

const mk = (n: number) => ({ id: String(n), content: '', account: { id: 'a' } }) as unknown as Status

// Posts 1000, 999, … down to `last`, paged by `cursor`.
function server(last: number) {
  const fetchTimeline = vi.fn(async (_kind: unknown, p: { cursor?: string; limit?: number } = {}) => {
    const from = p.cursor ? Number(p.cursor) - 1 : 1000
    const items: Status[] = []
    for (let n = from; n >= last && items.length < (p.limit ?? 20); n--) items.push(mk(n))
    return Object.assign(items, { nextCursor: items.length ? items.at(-1)!.id : null })
  })
  const client = { userKey: toUserKey('alice', 'example.social'), timelineOrder: mastodonTimelineOrder, fetchTimeline } as unknown as CaribouClient
  return { fetchTimeline, store: createTimelineStore('home', { clientSource: () => client }) }
}
const nums = (ids: string[]) => ids.map(Number)
const run = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => from - i)

beforeEach(() => { statusCache.value = new Map() })

describe('readAhead', () => {
  it('stops when enough, and loadMore then shows those posts with no request', async () => {
    const { store, fetchTimeline } = server(1)
    await store.load()
    await store.readAhead(() => store.ahead.value.some((s) => Number(s.id) <= 930), 400)
    expect(nums(store.statusIds.value)).toEqual(run(1000, 981))
    expect(nums(store.ahead.value.map((s) => s.id))).toEqual(run(980, 901))
    const calls = fetchTimeline.mock.calls.length
    for (let i = 0; i < 4; i++) await store.loadMore()
    expect(fetchTimeline.mock.calls.length).toBe(calls)
    expect(nums(store.statusIds.value)).toEqual(run(1000, 901))
    await store.loadMore()
    expect(nums(store.statusIds.value)).toEqual(run(1000, 881))
  })

  it('works when the first page itself sets it off', async () => {
    const { store } = server(1)
    let reading: Promise<boolean> | undefined
    const stop = effect(() => { if (store.statusIds.value.length > 0) reading ??= store.readAhead(() => false, 60) })
    await store.load()
    await reading
    stop()
    expect(store.ahead.value).toHaveLength(40)
  })

  it('says whether it read as far as it may, and waits for a page that is on its way', async () => {
    const { store, fetchTimeline } = server(1)
    await store.load()
    const answer = fetchTimeline.getMockImplementation()!
    let release = () => {}
    const held = new Promise<void>((r) => { release = r })
    fetchTimeline.mockImplementationOnce(async (...a) => { await held; return answer(...a) })
    const calls = fetchTimeline.mock.calls.length
    const more = store.loadMore()
    let done = false
    const ahead = store.readAhead(() => false, 100).finally(() => { done = true })
    await new Promise((r) => setTimeout(r, 5))
    expect([done, fetchTimeline.mock.calls.length - calls]).toEqual([false, 1])
    release()
    expect(await ahead).toBe(true)
    await more
    expect(fetchTimeline.mock.calls.slice(calls).map(([, p]) => p?.cursor)).toEqual(['981', '961', '921'])
    expect(nums([...store.statusIds.value, ...store.ahead.value.map((s) => s.id)])).toEqual(run(1000, 901))
    fetchTimeline.mockRejectedValue(new Error('down'))
    expect(await store.readAhead(() => false, 400)).toBe(false)
  })

  it('stops at the limit', async () => {
    const { store } = server(1)
    await store.load()
    await store.readAhead(() => false, 400)
    expect(store.statusIds.value.length + store.ahead.value.length).toBe(400)
  })

  // Pages with no posts (all of them hidden), each with a cursor.
  it.each([['the same cursor', () => 'c', 1], ['a new cursor each time', (n: number) => `c${n}`, 10]])(
    'empty pages with %s do not go on for ever, and loadMore still asks', async (_, cursor, requests) => {
      const { store, fetchTimeline } = server(1)
      await store.load()
      fetchTimeline.mockClear()
      let n = 0
      fetchTimeline.mockImplementation(async () => {
        if (++n > 50) throw new Error('no bound')
        return Object.assign([] as Status[], { nextCursor: cursor(n) })
      })
      await store.readAhead(() => false, 400)
      expect(n).toBeLessThanOrEqual(requests + 1)
      expect(store.hasMore.value).toBe(true)
      const before = n
      await store.loadMore()
      expect(n).toBe(before + 1)
    })

  it('keeps hasMore until the posts read ahead are shown', async () => {
    const { store } = server(970)
    await store.load()
    await store.readAhead(() => false, 400)
    expect(store.hasMore.value).toBe(true)
    await store.loadMore()
    expect(store.hasMore.value).toBe(false)
    expect(nums(store.statusIds.value)).toEqual(run(1000, 970))
  })

  it('a loadMore while a page is on its way shows each post once', async () => {
    const { store } = server(1)
    await store.load()
    const reading = store.readAhead(() => false, 100)
    await store.loadMore()
    await reading
    await store.loadMore()
    expect(nums(store.statusIds.value)).toEqual(run(1000, 941))
  })

  it('a failure is silent, and loadMore asks again', async () => {
    const { store, fetchTimeline } = server(1)
    await store.load()
    fetchTimeline.mockRejectedValueOnce(new Error('down'))
    await store.readAhead(() => false, 400)
    expect(store.error.value).toBeNull()
    await store.loadMore()
    expect(nums(store.statusIds.value)).toEqual(run(1000, 961))
  })

  it('a list that starts again drops the posts read ahead', async () => {
    const { store } = server(1)
    await store.load()
    await store.readAhead(() => false, 100)
    await store.load()
    expect(store.ahead.value).toEqual([])
    expect(nums(store.statusIds.value)).toEqual(run(1000, 981))
  })
})
