import { describe, expect, it, vi } from 'vitest'
import type { CaribouClient, Status } from '@beatzball/caribou-mastodon-client'
import { statusCache } from '../caches.js'
import { createThreadStore } from '../thread-store.js'

const FOCUSED = { id: '300', content: 'focused', account: { id: '42' } } as unknown as Status
const ANC: Status[]  = [
  { id: '299', content: 'anc',  account: { id: '42' } } as unknown as Status,
]
const DESC: Status[] = [
  { id: '301', content: 'desc', account: { id: '42' } } as unknown as Status,
]

describe('createThreadStore', () => {
  it('starts ready when initial is provided', () => {
    const store = createThreadStore({} as unknown as CaribouClient, '300', {
      initial: { focused: FOCUSED, ancestors: ANC, descendants: DESC },
    })
    expect(store.focused.value.status).toBe('ready')
    expect(store.context.value.status).toBe('ready')
    if (store.focused.value.status === 'ready') {
      expect(store.focused.value.data.id).toBe('300')
    }
    if (store.context.value.status === 'ready') {
      expect(store.context.value.data.ancestors[0]?.id).toBe('299')
      expect(store.context.value.data.descendants[0]?.id).toBe('301')
    }
  })

  it('skips fetch when initial is provided', async () => {
    const fetchStatus = vi.fn(async () => FOCUSED)
    const fetchThread = vi.fn(async () => ({ ancestors: ANC, descendants: DESC }))
    const client = { fetchStatus, fetchThread } as unknown as CaribouClient
    const store = createThreadStore(client, '300', {
      initial: { focused: FOCUSED, ancestors: ANC, descendants: DESC },
    })
    await store.load()
    expect(fetchStatus).not.toHaveBeenCalled()
    expect(fetchThread).not.toHaveBeenCalled()
  })

  it('parallel-fetches focused + context on load() when initial is absent', async () => {
    const fetchStatus = vi.fn(async () => FOCUSED)
    const fetchThread = vi.fn(async () => ({ ancestors: ANC, descendants: DESC }))
    const client = { fetchStatus, fetchThread } as unknown as CaribouClient
    const store = createThreadStore(client, '300', {})
    await store.load()
    expect(fetchStatus).toHaveBeenCalledWith('300')
    expect(fetchThread).toHaveBeenCalledWith('300')
    if (store.focused.value.status !== 'ready') throw new Error('expected ready')
    expect(store.focused.value.data.id).toBe('300')
    if (store.context.value.status !== 'ready') throw new Error('expected ready')
    expect(store.context.value.data.descendants[0]?.id).toBe('301')
  })

  it('captures focused-fetch failure into the focused signal independently', async () => {
    const focusedErr = Object.assign(new Error('boom'), { code: 'not_found' })
    const fetchStatus = vi.fn(async () => { throw focusedErr })
    const fetchThread = vi.fn(async () => ({ ancestors: ANC, descendants: DESC }))
    const client = { fetchStatus, fetchThread } as unknown as CaribouClient
    const store = createThreadStore(client, '300', {})
    await store.load()
    expect(store.focused.value.status).toBe('error')
    expect(store.context.value.status).toBe('ready')
  })

  it('publishes the post as soon as it is ready, before the replies', async () => {
    let sendContext!: (v: { ancestors: Status[]; descendants: Status[] }) => void
    const client = {
      fetchStatus: async () => FOCUSED,
      fetchThread: () => new Promise((r) => { sendContext = r }),
    } as unknown as CaribouClient
    const store = createThreadStore(client, '300', {})
    const done = store.load()
    await new Promise((r) => setTimeout(r, 0))
    expect(store.focused.value.status).toBe('ready')
    expect(store.context.value.status).toBe('loading')
    sendContext({ ancestors: ANC, descendants: DESC })
    await done
    expect(store.context.value.status).toBe('ready')
  })

  it('load() after a failure asks only for the part that failed', async () => {
    const fetchStatus = vi.fn(async () => FOCUSED)
    const fetchThread = vi.fn(async () => ({ ancestors: ANC, descendants: DESC }))
    fetchThread.mockRejectedValueOnce(new Error('boom'))
    const store = createThreadStore({ fetchStatus, fetchThread } as unknown as CaribouClient, '300', {})
    await store.load()
    expect([store.focused.value.status, store.context.value.status]).toEqual(['ready', 'error'])
    await store.load()
    expect(store.context.value.status).toBe('ready')
    expect(fetchStatus).toHaveBeenCalledTimes(1)
    expect(fetchThread).toHaveBeenCalledTimes(2)
  })

  it('a retry of a failed post does not wait for replies still on their way', async () => {
    const fetchStatus = vi.fn(async () => FOCUSED)
    fetchStatus.mockRejectedValueOnce(new Error('boom'))
    const fetchThread = vi.fn(() => new Promise<never>(() => {}))
    const store = createThreadStore({ fetchStatus, fetchThread } as unknown as CaribouClient, '300', {})
    void store.load()
    await new Promise((r) => setTimeout(r, 0))
    expect(store.focused.value.status).toBe('error')
    void store.load()
    await new Promise((r) => setTimeout(r, 0))
    expect(store.focused.value.status).toBe('ready')
    expect(fetchThread).toHaveBeenCalledTimes(1)
  })

  it('two loads at once share one request', async () => {
    const fetchStatus = vi.fn(async () => FOCUSED)
    const fetchThread = vi.fn(async () => ({ ancestors: ANC, descendants: DESC }))
    const store = createThreadStore({ fetchStatus, fetchThread } as unknown as CaribouClient, '300', {})
    await Promise.all([store.load(), store.load()])
    expect(fetchStatus).toHaveBeenCalledTimes(1)
    expect(fetchThread).toHaveBeenCalledTimes(1)
  })

  it('a late failure does not replace a thread that the page offered meanwhile', async () => {
    let fail!: (e: Error) => void
    const late = () => new Promise<never>((_, rej) => { const f = fail; fail = (e) => { f?.(e); rej(e) } })
    const store = createThreadStore({ fetchStatus: late, fetchThread: late } as unknown as CaribouClient, '300', {})
    const done = store.load()
    store.offer({ focused: FOCUSED, ancestors: ANC, descendants: DESC })
    fail(new Error('boom'))
    await done
    expect([store.focused.value.status, store.context.value.status]).toEqual(['ready', 'ready'])
  })

  it('_testOnlySetDescendants injects descendants into the context signal', () => {
    const store = createThreadStore({} as unknown as CaribouClient, '300', {
      initial: { focused: FOCUSED, ancestors: ANC, descendants: [] },
    })
    const newDesc = [{ id: '302', content: 'new', account: { id: '42' } } as unknown as Status]
    store._testOnlySetDescendants(newDesc)
    if (store.context.value.status !== 'ready') throw new Error('expected ready')
    expect(store.context.value.data.ancestors[0]?.id).toBe('299')
    expect(store.context.value.data.descendants.map((s) => s.id)).toEqual(['302'])
  })
})

describe('ThreadStore.offer', () => {
  const st = (id: string, extra: object = {}) =>
    ({ id, content: id, account: { id: '42' }, ...extra }) as unknown as Status

  it('updates the shown posts in place and adds new replies at the end', () => {
    statusCache.value = new Map()
    const store = createThreadStore({} as unknown as CaribouClient, '300', {
      initial: { focused: st('300'), ancestors: [st('299')], descendants: [st('301'), st('302')] },
    })
    // The instance may order replies differently on a later fetch.
    store.offer({
      focused: st('300', { content: 'edited' }),
      ancestors: [st('299')],
      descendants: [st('303'), st('302', { content: 'edited' }), st('301')],
    })
    if (store.focused.value.status !== 'ready' || store.context.value.status !== 'ready') throw new Error('not ready')
    expect(store.focused.value.data.content).toBe('edited')
    expect(store.context.value.data.descendants.map((s) => [s.id, s.content]))
      .toEqual([['301', '301'], ['302', 'edited'], ['303', '303']])
    expect(statusCache.value.get('302')!.content).toBe('edited')
  })

  it('keeps the reader flags of a post the reader favourited', () => {
    statusCache.value = new Map()
    const store = createThreadStore({} as unknown as CaribouClient, '300', {
      initial: { focused: st('300', { favourited: true }), ancestors: [], descendants: [] },
    })
    store.offer({ focused: st('300', { favourited: false }), ancestors: [], descendants: [] })
    if (store.focused.value.status !== 'ready') throw new Error('not ready')
    expect(store.focused.value.data.favourited).toBe(true)
  })
})
