import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaribouClient, Status } from '@beatzball/caribou-mastodon-client'
import { statusCache } from '../caches.js'
import { createProfileStore } from '../profile-store.js'

const FIXTURE: Status[] = [
  { id: '210', content: 'p1', account: { id: '42' } } as unknown as Status,
  { id: '209', content: 'p0', account: { id: '42' } } as unknown as Status,
]

beforeEach(() => {
  statusCache.value = new Map()
})

describe('createProfileStore', () => {
  it('skips load() when initial is provided', async () => {
    const fetchAccountStatuses = vi.fn()
    const client = { fetchAccountStatuses } as unknown as CaribouClient
    const store = createProfileStore('42', 'posts', {
      clientSource: () => client,
      initial: { statuses: FIXTURE, nextCursor: null },
    })
    await store.load()
    expect(fetchAccountStatuses).not.toHaveBeenCalled()
    expect(store.statuses.value.map((s) => s.id)).toEqual(['210', '209'])
  })

  it('a profile from elsewhere keeps its posts to itself and asks for nothing', async () => {
    const fetchAccountStatuses = vi.fn()
    const client = { fetchAccountStatuses } as unknown as CaribouClient
    statusCache.value = new Map([['210', { ...FIXTURE[0]!, content: 'mine' }]])
    const store = createProfileStore('42', 'posts', {
      clientSource: () => client, initial: { statuses: FIXTURE, nextCursor: '209' }, elsewhere: true,
    })
    expect(store.statuses.value.map((s) => s.content)).toEqual(['p1', 'p0'])
    store.offer([{ ...FIXTURE[1]!, content: 'p0 edited' }])
    expect(store.statuses.value.map((s) => s.content)).toEqual(['p1', 'p0 edited'])
    await store.load()
    await store.load()
    await store.loadMore()
    expect(fetchAccountStatuses).not.toHaveBeenCalled()
    expect([...statusCache.value.values()].map((s) => s.content)).toEqual(['mine'])
  })

  it('threads tab into fetchAccountStatuses', async () => {
    const fetchAccountStatuses = vi.fn(async () => FIXTURE)
    const client = { fetchAccountStatuses } as unknown as CaribouClient
    const store = createProfileStore('42', 'media', { clientSource: () => client })
    await store.load()
    expect(fetchAccountStatuses).toHaveBeenCalledWith('42', { tab: 'media', cursor: undefined })
  })

  it('loadMore appends with the cursor the last page named', async () => {
    let calls = 0
    const fetchAccountStatuses = vi.fn(async () => {
      calls++
      return calls === 1
        ? Object.assign([...FIXTURE], { nextCursor: '209' })
        : Object.assign([{ id: '208', content: 'p-1', account: { id: '42' } }] as unknown as Status[], { nextCursor: '208' })
    })
    const client = { fetchAccountStatuses } as unknown as CaribouClient
    const store = createProfileStore('42', 'posts', { clientSource: () => client })
    await store.load()
    await store.loadMore()
    expect(fetchAccountStatuses).toHaveBeenLastCalledWith('42', { tab: 'posts', cursor: '209' })
    expect(store.statuses.value.map((s) => s.id)).toEqual(['210', '209', '208'])
  })

  it('returns null page when client source is unavailable', async () => {
    const store = createProfileStore('42', 'posts', { clientSource: () => null })
    await store.load()
    expect(store.statuses.value).toEqual([])
    expect(store.hasMore.value).toBe(false)
  })

  it('captures fetch errors into the error signal', async () => {
    const fetchAccountStatuses = vi.fn(async () => {
      throw Object.assign(new Error('boom'), { code: 'unknown' })
    })
    const client = { fetchAccountStatuses } as unknown as CaribouClient
    const store = createProfileStore('42', 'posts', { clientSource: () => client })
    await store.load()
    expect(store.error.value).toMatchObject({ message: 'boom' })
    expect(store.loading.value).toBe(false)
  })

  it('a failed older page keeps the cursor, and the next one that works clears the error', async () => {
    const fetchAccountStatuses = vi.fn().mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue(Object.assign([], { nextCursor: null }))
    const store = createProfileStore('42', 'posts', {
      clientSource: () => ({ fetchAccountStatuses }) as unknown as CaribouClient,
      initial: { statuses: [], nextCursor: 'tok:a' },
    })
    await store.loadMore()
    expect(store.error.value).toMatchObject({ message: 'boom' })
    expect(store.nextCursor.value).toBe('tok:a')
    await store.loadMore()
    expect(fetchAccountStatuses).toHaveBeenLastCalledWith('42', { tab: 'posts', cursor: 'tok:a' })
    expect(store.error.value).toBeNull()
  })

  it.each([false, true])('pinned posts are apart, and an older page does not repeat one (elsewhere: %s)', async (elsewhere) => {
    const at = (id: string) => ({ ...FIXTURE[0]!, id })
    const fetchAccountStatuses = vi.fn(async () => Object.assign([at('pin'), at('old')], { nextCursor: null }))
    const store = createProfileStore('42', 'posts', {
      clientSource: () => ({ fetchAccountStatuses }) as unknown as CaribouClient, elsewhere,
      initial: { statuses: [at('new'), at('pin')], pinned: [at('pin')], nextCursor: 'tok:a' },
    })
    const ids = () => [store.pinned.value, store.statuses.value].map((l) => l.map((s) => s.id))
    expect(ids()).toEqual([['pin'], ['new']])
    await store.loadMore()
    expect(ids()).toEqual([['pin'], elsewhere ? ['new'] : ['new', 'old']])
  })

  it('a first page the client loads brings its pinned posts', async () => {
    const page = Object.assign([{ ...FIXTURE[0]!, id: 'b1' }], { nextCursor: null, pinned: [{ ...FIXTURE[0]!, id: 'b2' }] })
    const store = createProfileStore('42', 'posts', {
      clientSource: () => ({ fetchAccountStatuses: async () => page }) as unknown as CaribouClient,
    })
    await store.load()
    expect(store.pinned.value.map((s) => s.id)).toEqual(['b2'])
    expect(store.statuses.value.map((s) => s.id)).toEqual(['b1'])
  })
})
