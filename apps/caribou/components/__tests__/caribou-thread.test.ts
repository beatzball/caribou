import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CaribouError, type Status } from '@beatzball/caribou-mastodon-client'
import {
  activeClient, activeUserKey, addUserSession, clearKeptAlive, READER_READ_MS, users,
  type ThreadStore, type UserSession,
} from '@beatzball/caribou-state'

// Lets a test mark an object as a page-cache snapshot without going through
// `enterWithCache`.
const snapshots = vi.hoisted(() => new WeakSet<object>())
vi.mock('../_page-cache.js', async (importOriginal) => {
  const real = await importOriginal<typeof PageCache>()
  return {
    ...real,
    isCachedSnapshot: (data: unknown) =>
      (typeof data === 'object' && data !== null && snapshots.has(data)) || real.isCachedSnapshot(data),
  }
})
import '../caribou-thread.js'
import type { CaribouThread, ThreadInitial } from '../caribou-thread.js'
import type { CaribouStatusCard } from '../caribou-status-card.js'
import type * as PageCache from '../_page-cache.js'

const ACCT = { id: '1', acct: 'a', username: 'a', displayName: 'A', avatar: '', avatarStatic: '' }

function status(id: string, inReplyToId: string | null): Status {
  return {
    id, content: `<p>${id}</p>`, account: ACCT, createdAt: '2026-04-28T12:00:00Z', inReplyToId,
  } as unknown as Status
}

const A = status('a', null)
const B = status('b', 'a')
const F = status('f', 'b')
const C = status('c', 'f')
const D = status('d', 'c')
const E = status('e', 'd')
const G = status('g', 'e')

// One macrotask: lets the store's async work and the renders it causes finish.
const flush = () => new Promise<void>((r) => setTimeout(r, 0))

async function mount(initial: ThreadInitial | null, statusId = 'f'): Promise<CaribouThread> {
  const el = document.createElement('caribou-thread') as CaribouThread
  el.statusId = statusId
  if (initial) el.initial = initial
  document.body.appendChild(el)
  await flush()
  await el.updateComplete
  return el
}

function cards(el: CaribouThread): CaribouStatusCard[] {
  return [...el.shadowRoot!.querySelectorAll<CaribouStatusCard>('ul > li > caribou-status-card')]
}

afterEach(() => {
  document.body.replaceChildren()
  clearKeptAlive()
  activeUserKey.value = null
  users.value = new Map()
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('<caribou-thread> indent cap at depth 3', () => {
  it('caps depth at 3 for descendants more than 3 levels below focused', async () => {
    const el = await mount({ focused: F, ancestors: [A, B], descendants: [C, D, E, G] })
    const depths = cards(el).filter((c) => c.hasAttribute('data-depth')).map((c) => Number(c.dataset.depth))
    expect(depths).toEqual([1, 2, 3, 3])
  })

  it('renders ancestors (no indent), focused, then descendants (indented)', async () => {
    const el = await mount({ focused: F, ancestors: [A, B], descendants: [C] })
    const all = cards(el)
    expect(all.map((c) => c.dataset.id)).toEqual(['a', 'b', 'f', 'c'])
    expect(all.map((c) => c.getAttribute('variant'))).toEqual(['ancestor', 'ancestor', 'focused', 'descendant'])
    expect(all.map((c) => c.status)).toEqual([A, B, F, C])
  })

  it('indents each descendant row by its depth and leaves the rows above alone', async () => {
    const el = await mount({ focused: F, ancestors: [A], descendants: [C, D] })
    const rows = [...el.shadowRoot!.querySelectorAll<HTMLLIElement>('ul > li')]
    expect(rows.map((li) => li.dataset.depth)).toEqual([undefined, undefined, '1', '2'])
    expect(rows.map((li) => li.getAttribute('style'))).toEqual([
      null, null,
      'margin-inline-start:calc(var(--space-4) * 1)',
      'margin-inline-start:calc(var(--space-4) * 2)',
    ])
  })
})

describe('<caribou-thread> — depth recompute on descendant arrival', () => {
  it('recomputes data-depth on existing <li> when reparenting shifts depth', async () => {
    const F2 = status('f', null)
    // E replies to a status that is not in the tree yet, so it starts at the
    // deepest indent.
    const E2 = status('e', 'd')
    const el = await mount({ focused: F2, ancestors: [], descendants: [E2] })

    const cardBefore = el.shadowRoot!.querySelector<CaribouStatusCard>('caribou-status-card[data-id="e"]')!
    const liBefore = cardBefore.parentElement as HTMLLIElement
    expect(liBefore.dataset.depth).toBe('3')

    // D arrives and makes E a real depth-2 descendant of F (F → D → E).
    const D2 = status('d', 'f')
    const store = (el as unknown as { store: ThreadStore }).store
    store._testOnlySetDescendants([D2, E2] as Parameters<ThreadStore['_testOnlySetDescendants']>[0])
    await el.updateComplete

    const cardAfter = el.shadowRoot!.querySelector<CaribouStatusCard>('caribou-status-card[data-id="e"]')!
    expect(cardAfter).toBe(cardBefore)
    expect(cardAfter.parentElement).toBe(liBefore)
    expect(liBefore.dataset.depth).toBe('2')
    expect(cardAfter.dataset.depth).toBe('2')
    expect(liBefore.getAttribute('style')).toBe('margin-inline-start:calc(var(--space-4) * 2)')
    expect(cards(el).map((c) => c.dataset.id)).toEqual(['f', 'd', 'e'])
  })
})

describe('<caribou-thread> — data source', () => {
  it('makes no request when the server sent the thread, signed in or not', async () => {
    const el = await mount({ focused: F, ancestors: [], descendants: [] })
    expect(el.shadowRoot!.querySelectorAll('h1')).toHaveLength(1)
    expect(el.shadowRoot!.querySelector('h1')?.textContent).toBe('Thread')
    expect(cards(el).length).toBe(1)
    expect(el.shadowRoot!.querySelector('.loading')).toBeNull()
  })

  it('shows Loading… when it has neither a thread nor a client', async () => {
    const el = await mount(null)
    expect(el.shadowRoot!.querySelector('.loading')?.textContent).toBe('Loading…')
    expect(cards(el).length).toBe(0)
  })

  it('loads the thread through the signed-in client when it has no initial', async () => {
    addUserSession({
      userKey: 'alice@example.social', server: 'example.social', token: 'TOKEN',
      vapidKey: '', account: ACCT, createdAt: 1,
    } as unknown as UserSession)
    const client = activeClient.value!
    const fetchStatus = vi.spyOn(client, 'fetchStatus').mockResolvedValue(F)
    const fetchThread = vi.spyOn(client, 'fetchThread').mockResolvedValue({ ancestors: [B], descendants: [C] })
    const el = await mount(null)
    await flush()
    await el.updateComplete
    expect(fetchStatus).toHaveBeenCalledWith('f')
    expect(fetchThread).toHaveBeenCalledWith('f')
    expect(cards(el).map((c) => c.dataset.id)).toEqual(['b', 'f', 'c'])
  })

  it('reflects the status id to the statusid attribute', async () => {
    const el = await mount({ focused: F, ancestors: [], descendants: [] })
    expect(el.getAttribute('statusid')).toBe('f')
  })
})

describe('<caribou-thread> — a load that fails', () => {
  function signIn() {
    addUserSession({
      userKey: 'alice@example.social', server: 'example.social', token: 'TOKEN',
      vapidKey: '', account: ACCT, createdAt: 1,
    } as unknown as UserSession)
    const client = activeClient.value!
    return {
      fetchStatus: vi.spyOn(client, 'fetchStatus').mockResolvedValue(F),
      fetchThread: vi.spyOn(client, 'fetchThread').mockResolvedValue({ ancestors: [B], descendants: [C] }),
    }
  }
  const alerts = (el: CaribouThread) =>
    [...el.shadowRoot!.querySelectorAll('[role="alert"]')].map((a) => a.textContent)
  const retry = (el: CaribouThread) => el.shadowRoot!.querySelector<HTMLElement>('[data-action="retry"]')
  async function settle(el: CaribouThread) {
    await flush()
    await flush()
    await el.updateComplete
  }
  const ids = (el: CaribouThread) => cards(el).map((c) => c.dataset.id)

  it('shows the post while the replies are on their way', async () => {
    const { fetchThread } = signIn()
    let send!: (v: { ancestors: Status[]; descendants: Status[] }) => void
    fetchThread.mockReturnValue(new Promise((r) => { send = r }))
    const el = await mount(null)
    await settle(el)
    expect(ids(el)).toEqual(['f'])
    const focused = cards(el)[0]
    expect(el.shadowRoot!.querySelector('.loading')).not.toBeNull()
    send({ ancestors: [B], descendants: [C] })
    await settle(el)
    expect(ids(el)).toEqual(['b', 'f', 'c'])
    expect(cards(el)[1]).toBe(focused)
    expect(el.shadowRoot!.querySelector('.loading')).toBeNull()
  })

  it('the replies fail: the post stays, and Retry loads the rest', async () => {
    const { fetchStatus, fetchThread } = signIn()
    fetchThread.mockRejectedValueOnce(new CaribouError('server_error', 'HTTP 500'))
    const el = await mount(null)
    await settle(el)
    expect(ids(el)).toEqual(['f'])
    expect(alerts(el)).toEqual(['Could not load the rest of this thread.'])
    expect(el.shadowRoot!.querySelector('.loading')).toBeNull()
    retry(el)!.focus()
    retry(el)!.click()
    await settle(el)
    expect(ids(el)).toEqual(['b', 'f', 'c'])
    expect(alerts(el)).toEqual([])
    expect(fetchStatus).toHaveBeenCalledTimes(1)
    // The button is gone; focus stays in the thread.
    expect(el.shadowRoot!.activeElement?.tagName).toBe('UL')
  })

  it('the post fails: one alert, and Retry loads it', async () => {
    const { fetchStatus, fetchThread } = signIn()
    fetchStatus.mockRejectedValueOnce(new CaribouError('unreachable', 'network'))
    fetchThread.mockRejectedValueOnce(new CaribouError('unreachable', 'network'))
    const el = await mount(null)
    await settle(el)
    expect(ids(el)).toEqual([])
    expect(alerts(el)).toEqual(['Could not load this post.'])
    expect(el.shadowRoot!.querySelector('.loading')).toBeNull()
    retry(el)!.click()
    await settle(el)
    expect(ids(el)).toEqual(['b', 'f', 'c'])
    expect(alerts(el)).toEqual([])
  })

  it('a post that does not exist says so', async () => {
    const { fetchStatus, fetchThread } = signIn()
    fetchStatus.mockRejectedValue(new CaribouError('not_found', 'HTTP 404'))
    fetchThread.mockRejectedValue(new CaribouError('not_found', 'HTTP 404'))
    const el = await mount(null)
    await settle(el)
    expect(alerts(el)).toEqual(['This post is not available. It may be deleted, or you may not have access to it.'])
  })

  it('a Retry that fails again empties the alert, fills it again, and keeps the focused button', async () => {
    const { fetchStatus } = signIn()
    fetchStatus.mockRejectedValueOnce(new CaribouError('server_error', 'HTTP 500'))
    const el = await mount(null)
    await settle(el)
    let fail!: (e: Error) => void
    fetchStatus.mockReturnValue(new Promise((_, rej) => { fail = rej }))
    const button = retry(el)!
    button.focus()
    button.click()
    await settle(el)
    expect(alerts(el)).toEqual([''])
    expect(retry(el)).toBe(button)
    fail(new CaribouError('server_error', 'HTTP 500'))
    await settle(el)
    expect(alerts(el)).toEqual(['Could not load this post.'])
    expect(retry(el)).toBe(button)
    expect(el.shadowRoot!.activeElement).toBe(button)
  })

  // One half failed, the other never answers (#392).
  async function postFailedRepliesSlow() {
    const spies = signIn()
    spies.fetchStatus.mockRejectedValueOnce(new CaribouError('server_error', 'HTTP 500'))
    spies.fetchThread.mockReturnValue(new Promise(() => {}))
    const el = await mount(null)
    await settle(el)
    expect(alerts(el)).toEqual(['Could not load this post.'])
    return { ...spies, el }
  }

  it('Retry of the post ends when the post fails again, though the replies are still on their way', async () => {
    const { el, fetchStatus } = await postFailedRepliesSlow()
    fetchStatus.mockRejectedValueOnce(new CaribouError('server_error', 'HTTP 500'))
    const button = retry(el)!
    button.focus()
    button.click()
    await settle(el)
    expect(alerts(el)).toEqual(['Could not load this post.'])
    expect(button.hasAttribute('loading') || (button as unknown as { loading: boolean }).loading).toBe(false)
    expect(el.shadowRoot!.activeElement).toBe(button)
    // It works again.
    button.click()
    await settle(el)
    expect(ids(el)).toEqual(['f'])
  })

  it('Retry of the post ends when the post comes: replies that never failed only load', async () => {
    const { el } = await postFailedRepliesSlow()
    retry(el)!.focus()
    retry(el)!.click()
    await settle(el)
    expect(ids(el)).toEqual(['f'])
    expect(alerts(el)).toEqual([])
    expect(retry(el)).toBeNull()
    expect(el.shadowRoot!.querySelector('.loading')?.textContent).toBe('Loading the rest of the thread…')
    expect(el.shadowRoot!.activeElement?.tagName).toBe('UL')
  })

  it.each(['to another control', 'to nothing'])('a reader who moved on %s while a Retry ran keeps their place', async (where) => {
    const { fetchThread } = signIn()
    fetchThread.mockRejectedValueOnce(new CaribouError('server_error', 'HTTP 500'))
    const el = await mount(null)
    await settle(el)
    const other = document.createElement('input')
    document.body.append(other)
    let send!: (v: { ancestors: Status[]; descendants: Status[] }) => void
    fetchThread.mockReturnValueOnce(new Promise((r) => { send = r }))
    retry(el)!.focus()
    retry(el)!.click()
    await settle(el)
    if (where === 'to nothing') retry(el)!.blur()
    else other.focus()
    const place = document.activeElement
    send({ ancestors: [B], descendants: [C] })
    await settle(el)
    expect(retry(el)).toBeNull()
    expect(document.activeElement).toBe(place)
    expect(el.shadowRoot!.activeElement).toBeNull()
  })

  it('Retry after an account change reloads the page, and asks nothing as the earlier account', async () => {
    const { fetchStatus } = signIn()
    fetchStatus.mockRejectedValue(new CaribouError('server_error', 'HTTP 500'))
    const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {})
    const el = await mount(null)
    await settle(el)
    activeUserKey.value = null
    retry(el)!.click()
    await settle(el)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(fetchStatus).toHaveBeenCalledTimes(1)
  })

  it('a revisit after a failure loads again', async () => {
    const { fetchThread } = signIn()
    fetchThread.mockRejectedValueOnce(new CaribouError('server_error', 'HTTP 500'))
    const first = await mount(null)
    await settle(first)
    first.remove()
    const again = await mount(null)
    await settle(again)
    expect(ids(again)).toEqual(['b', 'f', 'c'])
    expect(alerts(again)).toEqual([])
  })

  // A private post is read only by the reader's client, so a revisit has no
  // page data that could say the post is gone (#404).
  describe('a revisit of a post only the reader\'s client can read', () => {
    async function revisit(after: (spies: ReturnType<typeof signIn>) => void, wait = READER_READ_MS) {
      const spies = signIn()
      const first = await mount(null)
      await settle(first)
      first.remove()
      const now = Date.now()
      vi.spyOn(Date, 'now').mockReturnValue(now + wait)
      after(spies)
      const again = await mount(null)
      await settle(again)
      return { ...spies, again }
    }

    it('says so when the post is gone', async () => {
      const { again } = await revisit(({ fetchStatus, fetchThread }) => {
        fetchStatus.mockRejectedValue(new CaribouError('not_found', 'HTTP 404'))
        fetchThread.mockRejectedValue(new CaribouError('not_found', 'HTTP 404'))
      })
      expect(ids(again)).toEqual([])
      expect(alerts(again)).toEqual(['This post is not available. It may be deleted, or you may not have access to it.'])
    })

    it('shows the post as it is now', async () => {
      const { again } = await revisit(({ fetchStatus }) => {
        fetchStatus.mockResolvedValue({ ...F, content: '<p>edited</p>' } as Status)
      })
      expect(ids(again)).toEqual(['b', 'f', 'c'])
      expect(cards(again)[1]!.status!.content).toBe('<p>edited</p>')
    })

    it('keeps the post when the read fails for another reason', async () => {
      const { again } = await revisit(({ fetchStatus, fetchThread }) => {
        fetchStatus.mockRejectedValue(new CaribouError('unreachable', 'network'))
        fetchThread.mockRejectedValue(new CaribouError('unreachable', 'network'))
      })
      expect(ids(again)).toEqual(['b', 'f', 'c'])
      expect(alerts(again)).toEqual([])
    })

    it('does not ask again right away', async () => {
      const { fetchStatus, fetchThread } = await revisit(() => {}, READER_READ_MS - 1000)
      expect(fetchStatus).toHaveBeenCalledTimes(1)
      expect(fetchThread).toHaveBeenCalledTimes(1)
    })
  })
})

describe('<caribou-thread> — fresh thread on a revisit', () => {
  it('updates the posts in place and adds a new reply at the end', async () => {
    const el = await mount({ focused: F, ancestors: [A], descendants: [C] })
    const H = status('h', 'f')
    el.initial = {
      focused: { ...F, content: '<p>edited</p>' } as Status, ancestors: [A], descendants: [H, C],
    }
    await flush()
    await el.updateComplete
    expect(cards(el).map((c) => c.getAttribute('data-id'))).toEqual(['a', 'f', 'c', 'h'])
    expect(cards(el)[1]!.status!.content).toBe('<p>edited</p>')
  })
})

describe('<caribou-thread> — a reply the reader sends (#362)', () => {
  const ME = 'alice@example.social'
  beforeEach(() => {
    addUserSession({
      userKey: ME, server: 'example.social', token: 'TOKEN', vapidKey: '', account: ACCT, createdAt: 1,
    } as unknown as UserSession)
  })
  const posted = async (el: CaribouThread, s: Status, userKey = ME) => {
    window.dispatchEvent(new CustomEvent('caribou:posted', { detail: { status: s, userKey } }))
    await flush()
    await el.updateComplete
  }
  const shown = (el: CaribouThread) => cards(el).map((c) => [c.dataset.id, c.dataset.depth])

  it('shows last, with the indent of a reply to its parent, and no row above moves', async () => {
    const H = status('h', 'f')
    const el = await mount({ focused: F, ancestors: [A], descendants: [C, H] })
    const before = cards(el)
    await posted(el, status('mine', 'c'))
    expect(shown(el)).toEqual([['a', undefined], ['f', undefined], ['c', '1'], ['h', '1'], ['mine', '2']])
    expect(cards(el).slice(0, 4)).toEqual(before)
  })

  it('a reply from another account does not show, though the parent has the same id', async () => {
    const el = await mount({ focused: F, ancestors: [], descendants: [] })
    await posted(el, status('mine', 'f'), 'bob@example.social')
    expect(shown(el)).toEqual([['f', undefined]])
  })

  it('works for a Bluesky thread, whose ids are AT URIs', async () => {
    const uri = (rkey: string) => `at://did:plc:alice/app.bsky.feed.post/${rkey}`
    const el = await mount({ focused: status(uri('f'), null), ancestors: [], descendants: [] }, uri('f'))
    await posted(el, status(uri('mine'), uri('f')))
    expect(shown(el)).toEqual([[uri('f'), undefined], [uri('mine'), '1']])
  })

  it('a thread that left the page does not listen', async () => {
    const el = await mount({ focused: F, ancestors: [], descendants: [] })
    const store = (el as unknown as { store: ThreadStore }).store
    el.remove()
    await posted(el, status('mine', 'f'))
    expect(store.context.value).toMatchObject({ data: { descendants: [] } })
  })
})

describe('<caribou-thread> — cached snapshot', () => {
  // #108 item 6, as in `caribou-timeline`: a snapshot is what the store was
  // filled from, so it must not be offered back as fresh data.
  it('does not offer a cached snapshot set after the store exists', async () => {
    const el = await mount({ focused: F, ancestors: [A], descendants: [C] })
    const store = (el as unknown as { store: ThreadStore }).store
    const offer = vi.spyOn(store, 'offer')
    const snapshot: ThreadInitial = { focused: F, ancestors: [A], descendants: [C] }
    snapshots.add(snapshot)
    el.initial = snapshot
    await flush()
    await el.updateComplete
    expect(offer).not.toHaveBeenCalled()

    const fresh: ThreadInitial = { focused: F, ancestors: [A], descendants: [C] }
    el.initial = fresh
    await flush()
    await el.updateComplete
    expect(offer).toHaveBeenCalledWith(fresh)
  })
})

describe('<caribou-thread> — next revisit', () => {
  it('paints the replies in the order the reader last saw', async () => {
    const R1 = status('r1', 'f')
    const R2 = status('r2', 'f')
    const CHILD = status('child', 'r1')
    const first = await mount({ focused: F, ancestors: [], descendants: [R1, R2] })
    first.initial = { focused: F, ancestors: [], descendants: [R1, CHILD, R2] }
    await flush()
    await first.updateComplete
    expect(cards(first).map((c) => c.getAttribute('data-id'))).toEqual(['f', 'r1', 'r2', 'child'])
    first.remove()

    // The page cache paints the snapshot it saved: the server's order.
    const again = await mount({ focused: F, ancestors: [], descendants: [R1, CHILD, R2] })
    expect(cards(again).map((c) => c.getAttribute('data-id'))).toEqual(['f', 'r1', 'r2', 'child'])
  })
})

describe('<caribou-thread> content warnings', () => {
  it('each card in the thread collapses its own content warning', async () => {
    const cw = (s: Status) => ({ ...s, spoilerText: `cw ${s.id}` }) as unknown as Status
    const el = await mount({ focused: cw(F), ancestors: [A], descendants: [cw(C)] })
    const all = cards(el)
    await Promise.all(all.map((c) => c.updateComplete))
    expect(all.map((c) => c.shadowRoot!.querySelector('.spoiler')?.textContent ?? null)).toEqual([null, 'cw f', 'cw c'])
    expect(all.map((c) => c.shadowRoot!.querySelector('.status-content') !== null)).toEqual([true, false, false])
  })
})
