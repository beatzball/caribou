import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CaribouError, type CaribouClient, type Status } from '@beatzball/caribou-mastodon-client'
import { accountCache, cacheStatus, readSource, statusCache } from '../caches.js'
import { createThreadStore, READER_READ_MS } from '../thread-store.js'
import { activeUserKey } from '../users.js'
import type { UserKey } from '@beatzball/caribou-auth'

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

  it('a thread from elsewhere writes nothing to the shared cache, now or later', async () => {
    statusCache.value = new Map()
    accountCache.value = new Map()
    const copy = (id: string, over: object = {}) =>
      ({ id, content: 'theirs', editedAt: '2099-01-01T00:00:00Z', account: { id: '42' }, ...over }) as unknown as Status
    const store = createThreadStore({} as CaribouClient, '300', {
      initial: { focused: copy('300'), ancestors: [copy('299')], descendants: [copy('301')] }, elsewhere: true,
    })
    store.offer({ focused: copy('300', { content: 'newer' }), ancestors: [copy('299')], descendants: [copy('301'), copy('302')] })
    expect(statusCache.value.size).toBe(0)
    expect(accountCache.value.has('42')).toBe(false)
    if (store.focused.value.status !== 'ready' || store.context.value.status !== 'ready') throw new Error('expected ready')
    expect(store.focused.value.data.content).toBe('newer')
    expect(store.context.value.data.descendants.map((s) => s.id)).toEqual(['301', '302'])
    // A post of the reader's own server with the same id is as it was sent.
    cacheStatus({ ...DESC[0]!, content: 'mine' } as Status)
    expect(statusCache.value.get('301')?.content).toBe('mine')
    expect(statusCache.value.get('301')?.editedAt).toBeUndefined()
  })

  it('a copy the reader\'s client read keeps its reader state in the cache', () => {
    activeUserKey.value = 'me@example.social' as never
    createThreadStore({} as CaribouClient, '300', {
      initial: { focused: { ...FOCUSED, favourited: true, filtered: [] } as Status, ancestors: [], descendants: [], source: readSource(activeUserKey.value) },
    })
    expect(statusCache.value.get('300')?.favourited).toBe(true)
  })

  it('a post that `accept` refuses ends as not_found, and is never cached', async () => {
    const wrong = { ...FOCUSED, id: '777' } as Status
    const client = {
      fetchStatus: vi.fn(async () => wrong),
      fetchThread: vi.fn(async () => ({ ancestors: [], descendants: [] })),
    } as unknown as CaribouClient
    const accept = vi.fn(() => false)
    const store = createThreadStore(client, '777', { accept })
    await store.load()
    expect(accept).toHaveBeenCalledWith(wrong)
    expect(store.focused.value).toMatchObject({ status: 'error', error: { code: 'not_found' } })
    expect(statusCache.value.has('777')).toBe(false)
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

describe('ThreadStore.readAsReader', () => {
  const st = (id: string) => ({ id, content: id, account: { id: '42' } }) as unknown as Status
  const ids = (store: ReturnType<typeof createThreadStore>) =>
    store.context.value.status === 'ready' ? store.context.value.data.descendants.map((s) => s.id) : store.context.value.status
  const seeded = (fetchThread: unknown, extra: object = {}) => createThreadStore(
    { fetchThread } as unknown as CaribouClient, '300',
    { initial: { focused: st('300'), ancestors: [], descendants: [st('301'), st('303')], ...extra } })

  it('puts the replies only the reader may see in their place', async () => {
    const store = seeded(async () => ({ ancestors: [st('299')], descendants: [st('301'), st('302'), st('303')] }))
    await store.readAsReader()
    expect(ids(store)).toEqual(['301', '302', '303'])
    expect(store.context.value).toMatchObject({ data: { ancestors: [{ id: '299' }] } })
  })

  it('asks once for a thread mounted twice, and again later: then new replies go last', async () => {
    vi.useFakeTimers()
    try {
      const fetchThread = vi.fn(async () => ({ ancestors: [], descendants: [st('301'), st('303')] }))
      const store = seeded(fetchThread)
      await Promise.all([store.readAsReader(), store.readAsReader()])
      await store.readAsReader()
      expect(fetchThread).toHaveBeenCalledTimes(1)
      vi.advanceTimersByTime(READER_READ_MS)
      fetchThread.mockResolvedValue({ ancestors: [], descendants: [st('301'), st('302'), st('303')] })
      await store.readAsReader()
      expect(ids(store)).toEqual(['301', '303', '302'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('a failure keeps the thread, and the next call asks again', async () => {
    const fetchThread = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue({ ancestors: [], descendants: [] })
    const store = seeded(fetchThread)
    await store.readAsReader()
    expect(ids(store)).toEqual(['301', '303'])
    await store.readAsReader()
    expect(ids(store)).toEqual([])
  })

  it('drops an answer that comes after the account changed', async () => {
    let send!: (v: unknown) => void
    const store = seeded(() => new Promise((r) => { send = r }))
    const done = store.readAsReader()
    activeUserKey.value = 'other@example.social'
    send({ ancestors: [], descendants: [st('secret')] })
    await done
    activeUserKey.value = null
    expect(ids(store)).toEqual(['301', '303'])
    expect(statusCache.value.has('secret')).toBe(false)
  })

  it('a context the server could not read is an error until the reader reads it', async () => {
    const store = seeded(async () => ({ ancestors: [], descendants: [st('301')] }), { descendants: [], contextFailed: true })
    expect(ids(store)).toBe('error')
    await store.readAsReader()
    expect(ids(store)).toEqual(['301'])
    // Page data with no replies never takes away the ones on screen.
    store.offer({ focused: st('300'), ancestors: [], descendants: [], contextFailed: true })
    expect(ids(store)).toEqual(['301'])
  })
})

describe('ThreadStore.readAgain', () => {
  const st = (id: string, content = id) => ({ id, content, account: { id: '42' } }) as unknown as Status
  const CONTEXT = { ancestors: [], descendants: [st('301')] }
  const shown = (store: ReturnType<typeof createThreadStore>) => {
    const post = store.focused.value
    return post.status === 'ready' ? post.data.content : post.status === 'error' ? post.error.code : post.status
  }
  async function loaded(fetchStatus: ReturnType<typeof vi.fn>, opts: { accept?: (s: Status) => boolean } = {}) {
    const fetchThread = vi.fn(async () => CONTEXT)
    const store = createThreadStore({ fetchStatus, fetchThread } as unknown as CaribouClient, '300', opts)
    await store.load()
    vi.advanceTimersByTime(READER_READ_MS)
    return { store, fetchThread }
  }
  beforeEach(() => { statusCache.value = new Map(); vi.useFakeTimers() })
  afterEach(() => { activeUserKey.value = null; vi.useRealTimers() })

  it('reads the post and the replies, and shows the newer post in place', async () => {
    const { store, fetchThread } = await loaded(vi.fn().mockResolvedValueOnce(st('300')).mockResolvedValue(st('300', 'newer')))
    const done = store.readAgain()
    expect(shown(store)).toBe('300')
    await done
    expect(shown(store)).toBe('newer')
    expect(statusCache.value.get('300')?.content).toBe('newer')
    expect(fetchThread).toHaveBeenCalledTimes(2)
  })

  it('a post that is gone ends as not_found, and load() asks for it again', async () => {
    const { store } = await loaded(vi.fn().mockResolvedValueOnce(st('300'))
      .mockRejectedValueOnce(new CaribouError('not_found', 'gone')).mockResolvedValue(st('300', 'back')))
    await store.readAgain()
    expect(shown(store)).toBe('not_found')
    await store.load()
    expect(shown(store)).toBe('back')
  })

  it('a post that `accept` now refuses ends as not_found', async () => {
    const accept = vi.fn().mockReturnValueOnce(true).mockReturnValue(false)
    const { store } = await loaded(vi.fn(async () => st('300')), { accept })
    await store.readAgain()
    expect(shown(store)).toBe('not_found')
  })

  it('any other failure keeps the post, and the next call asks again', async () => {
    const fetchStatus = vi.fn().mockResolvedValueOnce(st('300'))
      .mockRejectedValueOnce(new CaribouError('unreachable', 'network')).mockResolvedValue(st('300', 'newer'))
    const { store } = await loaded(fetchStatus)
    await store.readAgain()
    expect(shown(store)).toBe('300')
    await store.readAgain()
    expect(shown(store)).toBe('newer')
    await store.readAgain()
    expect(fetchStatus).toHaveBeenCalledTimes(3)
  })

  // A slow read, then a revisit after `READER_READ_MS`: two reads are open.
  describe('two reads open at once', () => {
    type Held = { ok: (s: unknown) => void; fail: (code: 'not_found' | 'unreachable') => void }
    const hold = (out: Held[]) => () => new Promise<never>((res, rej) => {
      out.push({ ok: (v) => { res(v as never) }, fail: (code) => { rej(new CaribouError(code, code)) } })
    })
    const settle = () => vi.advanceTimersByTimeAsync(0)
    async function twoReads() {
      const reads: Held[] = []
      const fetchStatus = vi.fn().mockResolvedValueOnce(st('300')).mockImplementation(hold(reads))
      const { store } = await loaded(fetchStatus)
      void store.readAgain()
      vi.advanceTimersByTime(READER_READ_MS)
      void store.readAgain()
      expect(reads).toHaveLength(2)
      return { store, fetchStatus, reads, older: reads[0]!, newer: reads[1]! }
    }
    const cachedText = () => statusCache.value.get('300')?.content

    it('the newer found it gone: a late success does not bring it back', async () => {
      const { store, older, newer } = await twoReads()
      newer.fail('not_found')
      await settle()
      older.ok(st('300', 'old'))
      await settle()
      expect(shown(store)).toBe('not_found')
      expect(cachedText()).toBe('300')
    })

    it('the newer showed it: a late not_found or an older copy changes nothing', async () => {
      for (const end of [(o: Held) => { o.fail('not_found') }, (o: Held) => { o.ok(st('300', 'old')) }]) {
        const { store, older, newer } = await twoReads()
        newer.ok(st('300', 'newer'))
        await settle()
        end(older)
        await settle()
        expect(shown(store)).toBe('newer')
        expect(cachedText()).toBe('newer')
      }
    })

    it('the older answers first: only the newer one counts', async () => {
      for (const end of [(o: Held) => { o.fail('not_found') }, (o: Held) => { o.ok(st('300', 'old')) }]) {
        const { store, older, newer } = await twoReads()
        end(older)
        await settle()
        expect(shown(store)).toBe('300')
        expect(cachedText()).toBe('300')
        newer.ok(st('300', 'newer'))
        await settle()
        expect(shown(store)).toBe('newer')
      }
    })

    it('an old failure does not end the newer read\'s wait', async () => {
      const { store, fetchStatus, older } = await twoReads()
      older.fail('unreachable')
      await settle()
      void store.readAgain()
      expect(fetchStatus).toHaveBeenCalledTimes(3)
    })

    it('Retry after the newer found it gone: the old answer does not count, its own does', async () => {
      const { store, reads, older, newer } = await twoReads()
      newer.fail('not_found')
      await settle()
      void store.load()
      older.ok(st('300', 'old'))
      await settle()
      expect(shown(store)).toBe('loading')
      reads[2]!.ok(st('300', 'back'))
      await settle()
      expect(shown(store)).toBe('back')
      expect(cachedText()).toBe('back')
    })

    it('a first load still open when a newer read found it gone: Retry asks anew', async () => {
      const reads: Held[] = []
      const store = createThreadStore({
        fetchStatus: vi.fn(hold(reads)), fetchThread: vi.fn(async () => CONTEXT),
      } as unknown as CaribouClient, '300', {})
      void store.load()
      store.offer({ focused: st('300'), ...CONTEXT })
      vi.advanceTimersByTime(READER_READ_MS)
      void store.readAgain()
      reads[1]!.fail('not_found')
      await settle()
      void store.load()
      expect(reads).toHaveLength(3)
      reads[0]!.ok(st('300', 'old'))
      await settle()
      expect(shown(store)).toBe('loading')
      reads[2]!.fail('not_found')
      await settle()
      expect(shown(store)).toBe('not_found')
    })

    it('the replies: an older answer does not undo the newer copies', async () => {
      const reads: Held[] = []
      const fetchThread = vi.fn().mockResolvedValueOnce(CONTEXT).mockImplementation(hold(reads))
      const store = createThreadStore({ fetchStatus: vi.fn(async () => st('300')), fetchThread } as unknown as CaribouClient, '300', {})
      await store.load()
      for (let i = 0; i < 2; i++) {
        vi.advanceTimersByTime(READER_READ_MS)
        void store.readAgain()
      }
      reads[1]!.ok({ ancestors: [], descendants: [st('301', 'newer')] })
      await settle()
      reads[0]!.ok({ ancestors: [], descendants: [st('301', 'old')] })
      await settle()
      expect(store.context.value).toMatchObject({ data: { descendants: [{ content: 'newer' }] } })
      expect(statusCache.value.get('301')?.content).toBe('newer')
    })
  })

  it.each(['ok', 'gone'])('drops an answer (%s) that comes after the account changed', async (how) => {
    let end!: () => void
    const { store } = await loaded(vi.fn().mockResolvedValueOnce(st('300')).mockReturnValue(new Promise((res, rej) => {
      end = () => { if (how === 'ok') res(st('300', 'secret')); else rej(new CaribouError('not_found', 'gone')) }
    })))
    const done = store.readAgain()
    activeUserKey.value = 'other@example.social'
    end()
    await done
    expect(shown(store)).toBe('300')
    expect(statusCache.value.get('300')?.content).not.toBe('secret')
  })
})

describe('ThreadStore.addOwn', () => {
  const st = (id: string, inReplyToId: string | null = null, content = id) =>
    ({ id, content, inReplyToId, account: { id: '42' } }) as unknown as Status
  const SEED = { focused: st('300'), ancestors: [st('299')], descendants: [st('301', '300'), st('302', '300')] }
  const ME = 'me@example.social' as UserKey
  const MINE = st('310', '301')
  const ids = (store: ReturnType<typeof createThreadStore>) =>
    store.context.value.status === 'ready' ? store.context.value.data.descendants.map((s) => s.id) : store.context.value.status
  const seeded = (client: object = {}, opts: object = {}) =>
    createThreadStore({ userKey: ME, ...client } as CaribouClient, '300', { initial: SEED, ...opts })
  beforeEach(() => { statusCache.value = new Map() })
  afterEach(() => { activeUserKey.value = null; vi.useRealTimers() })

  it('a reply to the post, to a reply, or to the reader\'s own new reply goes last, once', () => {
    const store = seeded()
    store.addOwn(MINE, ME)
    store.addOwn(MINE, ME)
    store.addOwn(st('311', '310'), ME)
    store.addOwn(st('312', '300'), ME)
    expect(ids(store)).toEqual(['301', '302', '310', '311', '312'])
  })

  it('a new post, a reply to a post above, and a reply in another thread are left out', () => {
    const store = seeded()
    for (const s of [st('310'), st('311', '299'), st('312', '900')]) store.addOwn(s, ME)
    expect(ids(store)).toEqual(['301', '302'])
  })

  it('is left out of a thread from another server: the same id is another post there', () => {
    const store = seeded({}, { elsewhere: true })
    store.addOwn(MINE, ME)
    expect(ids(store)).toEqual(['301', '302'])
  })

  it('a refetch that has it shows it once, with the newer copy', async () => {
    vi.useFakeTimers()
    const newer = st('310', '301', 'newer')
    const fetchThread = vi.fn(async () => ({ ancestors: [], descendants: [st('301', '300'), newer, st('302', '300')] }))
    const store = seeded({ fetchThread }, { initial: { ...SEED, source: readSource(null as never) } })
    store.addOwn(MINE, ME)
    await store.readAsReader()
    expect(ids(store)).toEqual(['301', '302', '310'])
    expect(store.context.value).toMatchObject({ data: { descendants: [{}, {}, { content: 'newer' }] } })
    store.offer({ ...SEED, descendants: [st('301', '300'), newer, st('302', '300')] })
    expect(ids(store)).toEqual(['301', '302', '310'])
  })

  it('a refetch from before it was sent does not take it away', async () => {
    let send!: (v: unknown) => void
    const store = seeded({ fetchThread: () => new Promise((r) => { send = r }) })
    const done = store.readAsReader()
    store.addOwn(MINE, ME)
    send({ ancestors: [], descendants: SEED.descendants })
    await done
    expect(ids(store)).toEqual(['301', '302', '310'])
    store.offer(SEED)
    expect(ids(store)).toEqual(['301', '302', '310'])
  })

  // The reader's own view comes after they replied: rows have been read.
  it.each([
    ['has it in another place', [st('301', '300'), MINE, st('302', '300')], ['301', '302', '310']],
    ['has a private reply too', [st('301', '300'), st('305', '301'), st('302', '300')], ['301', '302', '310', '305']],
    ['lacks its parent', [st('302', '300')], ['301', '302', '310']],
  ])('the first answer as the reader %s: no row moves, and it stays', async (_, descendants, order) => {
    const store = seeded({ fetchThread: async () => ({ ancestors: [], descendants }) })
    store.addOwn(MINE, ME)
    await store.readAsReader()
    expect(ids(store)).toEqual(order)
  })

  it('a reply in some other thread does not change how the first answer joins', async () => {
    const store = seeded({ fetchThread: async () => ({ ancestors: [], descendants: [st('301', '300'), st('305', '301'), st('302', '300')] }) })
    store.addOwn(st('990', '900'), ME)
    await store.readAsReader()
    expect(ids(store)).toEqual(['301', '305', '302'])
  })

  it('a reply another account sent is left out, though its parent has the same id', () => {
    const store = seeded()
    store.addOwn(MINE, 'other@example.social' as UserKey)
    expect(ids(store)).toEqual(['301', '302'])
  })

  it('sent while the replies are on their way: shows when they come', async () => {
    let send!: (v: unknown) => void
    const store = createThreadStore({
      userKey: ME, fetchStatus: async () => st('300'), fetchThread: () => new Promise((r) => { send = r }),
    } as unknown as CaribouClient, '300', {})
    const done = store.load()
    store.addOwn(MINE, ME)
    expect(ids(store)).toBe('loading')
    send(SEED)
    await done
    expect(ids(store)).toEqual(['301', '302', '310'])
  })

  it('a reply sent as another account is not added to the earlier account\'s thread', () => {
    const store = seeded()
    activeUserKey.value = 'other@example.social'
    store.addOwn(MINE, ME)
    expect(ids(store)).toEqual(['301', '302'])
  })
})

// Whoever is active when an answer lands, the store belongs to the account it
// was made under.
describe('a thread store after an account change', () => {
  const st = (id: string) => ({ id, content: id, account: { id: '42' } }) as unknown as Status
  const SEED = { focused: st('300'), ancestors: [], descendants: [], contextFailed: true }
  function held() {
    const out: { ok: () => void; fail: () => void }[] = []
    const ask = (data: unknown) => vi.fn(() => new Promise<never>((res, rej) => {
      out.push({ ok: () => { res(data as never) }, fail: () => { rej(new CaribouError('not_found', 'gone')) } })
    }))
    const client = {
      userKey: 'a@example.social',
      fetchStatus: ask(st('secret-post')), fetchThread: ask({ ancestors: [st('secret-up')], descendants: [st('secret-reply')] }),
    }
    return { client: client as unknown as CaribouClient, calls: client, out }
  }
  const code = (x: { status: string; error?: { code: string } }) => x.status === 'error' ? x.error!.code : x.status

  beforeEach(() => {
    statusCache.value = new Map()
    activeUserKey.value = 'a@example.social'
  })
  afterEach(() => { activeUserKey.value = null })

  for (const how of ['ok', 'fail'] as const) {
    it(`load(): both halves drop a late answer (${how}) and do not stay loading`, async () => {
      const { client, out } = held()
      const store = createThreadStore(client, '300', {})
      const done = store.load()
      activeUserKey.value = 'b@example.social'
      for (const o of out) o[how]()
      await done
      expect([code(store.focused.value), code(store.context.value)]).toEqual(['unknown', 'unknown'])
      expect([...statusCache.value.keys()]).toEqual([])
    })

    it(`readAsReader() after contextFailed drops a late answer (${how}) and does not stay loading`, async () => {
      const { client, out } = held()
      const store = createThreadStore(client, '300', { initial: SEED })
      const done = store.readAsReader()
      activeUserKey.value = 'b@example.social'
      out[0]![how]()
      await done
      expect(code(store.context.value)).toBe('unknown')
      expect(store.focused.value.status).toBe('ready')
      expect([...statusCache.value.keys()]).toEqual(['300'])
    })
  }

  it('an account change and back (A, B, A) drops the answer too', async () => {
    const { client, out } = held()
    const store = createThreadStore(client, '300', {})
    const done = store.load()
    activeUserKey.value = 'b@example.social'
    activeUserKey.value = 'a@example.social'
    for (const o of out) o.ok()
    await done
    expect([code(store.focused.value), code(store.context.value)]).toEqual(['unknown', 'unknown'])
  })

  it('asks nothing more with the earlier account\'s client', async () => {
    const { client, calls } = held()
    const empty = createThreadStore(client, '300', {})
    const failed = createThreadStore(client, '300', { initial: SEED })
    const ready = createThreadStore(client, '300', { initial: { ...SEED, contextFailed: false } })
    activeUserKey.value = 'b@example.social'
    await Promise.all([empty.load(), failed.readAsReader(), ready.readAsReader()])
    expect(calls.fetchStatus).not.toHaveBeenCalled()
    expect(calls.fetchThread).not.toHaveBeenCalled()
    expect([code(empty.focused.value), code(empty.context.value), code(ready.context.value)]).toEqual(['unknown', 'unknown', 'ready'])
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
