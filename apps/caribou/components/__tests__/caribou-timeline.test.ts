import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  activeUserKey, clearKeptAlive, statusCache, users, type TimelineStore,
} from '@beatzball/caribou-state'
import '../caribou-timeline.js'
import type { CaribouTimeline, TimelineInitial, TimelineKind } from '../caribou-timeline.js'
import { CaribouStatusCard } from '../caribou-status-card.js'
import { QUICK_MS, SPLASH_ID, showSplash } from '../_splash.js'

const ACCT = { id: '1', acct: 'a', username: 'a', displayName: 'A', avatar: '', avatarStatic: '' }
const mkStatus = (id: string) => ({
  id,
  content: `<p>${id}</p>`,
  account: ACCT,
  createdAt: '2026-05-08T12:00:00Z',
  inReplyToId: null,
})
type Fixture = ReturnType<typeof mkStatus>

// Fixtures leave out the long tail of Status fields the timeline never
// reads; the casts stay at the two seams that take real statuses.
const asInitial = (statuses: Fixture[], nextCursor: string | null = null) =>
  ({ statuses, nextCursor }) as unknown as TimelineInitial
const asStatuses = (xs: Fixture[]) => xs as unknown as Parameters<TimelineStore['_testOnlyPrepend']>[0]

// A signal behind the store's read-only type is writable; tests drive the
// loading and error states through it.
type Writable<T> = { value: T }

// Gives the store a client, as a signed-in browser has. No test lets that
// client reach the network: the paging tests replace `store.loadMore`.
function signIn() {
  const userKey = 'alice@example.social' as NonNullable<typeof activeUserKey.value>
  users.value = new Map([[userKey, {
    userKey, server: 'example.social', token: 'TOKEN', generation: 'G', vapidKey: '', createdAt: 1,
    account: {} as never,
  }]])
  activeUserKey.value = userKey
}

const storeOf = (tl: CaribouTimeline) => (tl as unknown as { store: TimelineStore }).store

// The timeline and its cards each finish in their own update; a card also
// schedules a second one (absolute → relative time).
async function settle(tl: CaribouTimeline) {
  while (!(await tl.updateComplete)) { /* until no update is pending */ }
  for (const card of tl.shadowRoot!.querySelectorAll<CaribouStatusCard>('caribou-status-card')) {
    while (!(await card.updateComplete)) { /* same for each card */ }
  }
}

async function mount(
  kind: TimelineKind, initial: TimelineInitial | null, parent: Element = document.body,
): Promise<CaribouTimeline> {
  const tl = document.createElement('caribou-timeline') as CaribouTimeline
  tl.kind = kind
  tl.initial = initial
  parent.appendChild(tl)
  await settle(tl)
  return tl
}

const listItems = (tl: CaribouTimeline) =>
  Array.from(tl.shadowRoot!.querySelector('ul')!.children) as HTMLLIElement[]
const banner = (tl: CaribouTimeline) => tl.shadowRoot!.querySelector('caribou-new-posts-banner')!
const bannerButton = (tl: CaribouTimeline) => banner(tl).shadowRoot!.querySelector<HTMLElement>('[data-action="apply-new-posts"]')
const sentinel = (tl: CaribouTimeline) => tl.shadowRoot!.querySelector<HTMLAnchorElement>('a[data-sentinel]')

// Stand-in observer: records what is observed and lets a test fire an entry.
class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = []
  targets = new Set<Element>()
  observeCalls = 0
  constructor(private callback: (entries: IntersectionObserverEntry[]) => void) {
    FakeIntersectionObserver.instances.push(this)
  }
  observe(el: Element) { this.targets.add(el); this.observeCalls++ }
  unobserve(el: Element) { this.targets.delete(el) }
  disconnect() { this.targets.clear() }
  fire(isIntersecting: boolean) {
    this.callback([...this.targets].map((target) => ({ target, isIntersecting }) as IntersectionObserverEntry))
  }
}

beforeEach(() => {
  document.body.replaceChildren()
  // A test that follows the "Older posts" link leaves `?max_id=` in the
  // address, and the timeline keeps no store for an older page.
  history.replaceState(null, '', '/')
  clearKeptAlive()
  statusCache.value = new Map()
  FakeIntersectionObserver.instances = []
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
})
afterEach(() => {
  document.body.replaceChildren()
  activeUserKey.value = null
  users.value = new Map()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('<caribou-timeline> — keyed list', () => {
  it('renders one card per initial status, in order, keyed by id', async () => {
    const initial = Array.from({ length: 3 }, (_, i) => mkStatus(`s${i}`))
    const tl = await mount('local', asInitial(initial, 's2'))
    const cards = listItems(tl).map((li) => li.firstElementChild as CaribouStatusCard)
    expect(cards.map((c) => c.dataset.statusId)).toEqual(['s0', 's1', 's2'])
    expect(cards.map((c) => c.status)).toEqual(initial)
    expect(cards[0]!.shadowRoot!.textContent).toContain('s0')
  })

  it('keeps surviving card identity across applyNewPosts prepend', async () => {
    const initial = Array.from({ length: 10 }, (_, i) => mkStatus(`s${i}`))
    const tl = await mount('home', asInitial(initial))
    const beforeRefs = listItems(tl)
    expect(beforeRefs).toHaveLength(10)

    storeOf(tl)._testOnlyPrepend(asStatuses([mkStatus('n2'), mkStatus('n1'), mkStatus('n0')]))
    await settle(tl)
    bannerButton(tl)!.click()
    await settle(tl)

    const afterRefs = listItems(tl)
    expect(afterRefs).toHaveLength(13)
    expect(afterRefs.slice(0, 3).map((li) => (li.firstElementChild as HTMLElement).dataset.statusId))
      .toEqual(['n2', 'n1', 'n0'])
    // The original 10 now occupy positions 3..12 with identity preserved.
    for (let i = 0; i < 10; i++) {
      expect(afterRefs[i + 3]).toBe(beforeRefs[i])
    }
  })

  it('keeps card-internal <img> identity across applyNewPosts prepend', async () => {
    const initial = [mkStatus('s0'), mkStatus('s1')]
    initial[0]!.account = { ...ACCT, avatar: 'https://example.test/a.png', avatarStatic: 'https://example.test/a.png' }
    const tl = await mount('home', asInitial(initial))

    const firstLi = listItems(tl)[0]!
    const beforeImg = (firstLi.firstElementChild as HTMLElement).shadowRoot!.querySelector('img')!

    storeOf(tl)._testOnlyPrepend(asStatuses([mkStatus('n0')]))
    await settle(tl)
    bannerButton(tl)!.click()
    await settle(tl)

    // s0 moved from index 0 to index 1: same <li>, same <img> — a new node
    // would flicker the avatar and fetch it again.
    const survivor = listItems(tl)[1]!
    expect(survivor).toBe(firstLi)
    expect((survivor.firstElementChild as HTMLElement).shadowRoot!.querySelector('img')).toBe(beforeImg)
  })

  it('preserves scrollTop across applyNewPosts prepend', async () => {
    const container = document.createElement('div')
    container.style.height = '400px'
    container.style.overflow = 'auto'
    document.body.appendChild(container)

    const initial = Array.from({ length: 50 }, (_, i) => mkStatus(`s${i}`))
    const tl = await mount('home', asInitial(initial), container)

    container.scrollTop = 800
    expect(container.scrollTop).toBe(800)

    storeOf(tl)._testOnlyPrepend(asStatuses([mkStatus('n0'), mkStatus('n1'), mkStatus('n2')]))
    await settle(tl)
    bannerButton(tl)!.click()
    await settle(tl)

    expect(listItems(tl)).toHaveLength(53)
    expect(container.scrollTop).toBe(800)
  })
})

describe('<caribou-timeline> — polling stays cheap', () => {
  // Two ways a card can be touched. `setter`: the parent wrote `.status`.
  // Lit writes an object binding on every parent render, and the card drops
  // the write when the reference is unchanged — so the number that matters
  // is `render`: the card did work and may have replaced its DOM.
  function watchCards() {
    const proto = CaribouStatusCard.prototype
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'status')!
    const counts = { setter: 0, render: 0 }
    Object.defineProperty(proto, 'status', {
      ...descriptor,
      set(this: unknown, v: unknown) {
        counts.setter++
        descriptor.set!.call(this, v)
      },
    })
    const render = proto.render
    proto.render = function (this: CaribouStatusCard) {
      counts.render++
      return render.call(this)
    }
    return {
      counts,
      restore() {
        Object.defineProperty(proto, 'status', descriptor)
        proto.render = render
      },
    }
  }

  it('does not touch any card on a poll that finds nothing', async () => {
    const tl = await mount('home', asInitial(Array.from({ length: 5 }, (_, i) => mkStatus(`s${i}`))))
    const timelineRender = vi.spyOn(tl, 'render')
    const watch = watchCards()
    try {
      // No client → the poll resolves empty and no signal changes.
      await storeOf(tl).poll()
      await settle(tl)
      expect(watch.counts).toEqual({ setter: 0, render: 0 })
      expect(timelineRender).not.toHaveBeenCalled()
    } finally {
      watch.restore()
    }
  })

  it('does not touch any card when a poll only buffers new posts', async () => {
    const tl = await mount('home', asInitial(Array.from({ length: 5 }, (_, i) => mkStatus(`s${i}`))))
    const before = listItems(tl)
    const watch = watchCards()
    try {
      // Same store writes a poll makes when it finds posts: the global
      // status cache gets a new Map and the new-posts buffer grows.
      storeOf(tl)._testOnlyPrepend(asStatuses([mkStatus('n0'), mkStatus('n1')]))
      await settle(tl)

      expect(bannerButton(tl)?.textContent?.trim()).toBe('2 new posts')
      expect(watch.counts.render).toBe(0)
      const after = listItems(tl)
      expect(after).toHaveLength(5)
      after.forEach((li, i) => expect(li).toBe(before[i]))
    } finally {
      watch.restore()
    }
  })

  it('does not touch any card when the cache changes for a status it does not show', async () => {
    const tl = await mount('home', asInitial(Array.from({ length: 3 }, (_, i) => mkStatus(`s${i}`))))
    const timelineRender = vi.spyOn(tl, 'render')
    const watch = watchCards()
    try {
      const next = new Map(statusCache.value)
      next.set('elsewhere', mkStatus('elsewhere') as unknown as Parameters<typeof next.set>[1])
      statusCache.value = next
      await settle(tl)
      expect(watch.counts).toEqual({ setter: 0, render: 0 })
      expect(timelineRender).not.toHaveBeenCalled()
    } finally {
      watch.restore()
    }
  })

  it('renders only the card whose status object changed', async () => {
    const tl = await mount('home', asInitial(Array.from({ length: 3 }, (_, i) => mkStatus(`s${i}`))))
    const cards = listItems(tl).map((li) => li.firstElementChild as CaribouStatusCard)
    const watch = watchCards()
    try {
      const edited = { ...mkStatus('s1'), content: '<p>edited</p>' }
      const next = new Map(statusCache.value)
      next.set('s1', edited as unknown as Parameters<typeof next.set>[1])
      statusCache.value = next
      await settle(tl)
      expect(watch.counts.render).toBe(1)
      expect(cards[1]!.shadowRoot!.textContent).toContain('edited')
      expect(listItems(tl).map((li) => li.firstElementChild)).toEqual(cards)
    } finally {
      watch.restore()
    }
  })

  it('polls only for the home timeline, and stops when disconnected', async () => {
    const home = await mount('home', asInitial([mkStatus('s0')]))
    const local = await mount('local', asInitial([mkStatus('s1')], 's1'))
    const homePoll = vi.spyOn(storeOf(home), 'poll')
    const localPoll = vi.spyOn(storeOf(local), 'poll')

    // The poller runs at once when the tab becomes visible.
    document.dispatchEvent(new Event('visibilitychange'))
    expect(homePoll).toHaveBeenCalledTimes(1)
    expect(localPoll).not.toHaveBeenCalled()

    home.remove()
    document.dispatchEvent(new Event('visibilitychange'))
    expect(homePoll).toHaveBeenCalledTimes(1)
  })
})

describe('<caribou-timeline> — new-posts banner', () => {
  it('shows nothing until the store has buffered posts', async () => {
    const tl = await mount('home', asInitial([mkStatus('s0')]))
    expect(bannerButton(tl)).toBeNull()
  })

  it('shows the count, and a click moves the buffered posts into the list', async () => {
    const tl = await mount('home', asInitial([mkStatus('s0')]))
    storeOf(tl)._testOnlyPrepend(asStatuses([mkStatus('n0')]))
    await settle(tl)
    expect(bannerButton(tl)!.textContent!.trim()).toBe('1 new post')
    // The list stays as it was while the banner shows.
    expect(listItems(tl)).toHaveLength(1)

    bannerButton(tl)!.click()
    await settle(tl)
    expect(listItems(tl).map((li) => (li.firstElementChild as HTMLElement).dataset.statusId))
      .toEqual(['n0', 's0'])
    expect(bannerButton(tl)).toBeNull()
  })

  it('applies new posts for an apply-new-posts event from the banner', async () => {
    const tl = await mount('home', asInitial([mkStatus('s0')]))
    storeOf(tl)._testOnlyPrepend(asStatuses([mkStatus('n0')]))
    await settle(tl)
    banner(tl).dispatchEvent(new CustomEvent('apply-new-posts', { bubbles: true, composed: true }))
    await settle(tl)
    expect(listItems(tl)).toHaveLength(2)
  })
})

describe('<caribou-timeline> — states', () => {
  it('seeds from initial without a fetch', async () => {
    const tl = document.createElement('caribou-timeline') as CaribouTimeline
    tl.kind = 'local'
    tl.initial = asInitial([mkStatus('s0')], 's0')
    document.body.appendChild(tl)
    // First render already has the card: no loading or empty flash.
    await tl.updateComplete
    expect(listItems(tl)).toHaveLength(1)
    expect(tl.shadowRoot!.textContent).not.toContain('Loading your timeline')
    expect(tl.shadowRoot!.textContent).not.toContain('No posts yet')
  })

  it('shows the loading notice on the first render when it has to fetch', async () => {
    const tl = document.createElement('caribou-timeline') as CaribouTimeline
    tl.kind = 'home'
    document.body.appendChild(tl)
    await tl.updateComplete
    expect(tl.shadowRoot!.textContent).toContain('Loading your timeline…')
    // No client → the load resolves empty.
    await new Promise((r) => setTimeout(r, 0))
    await settle(tl)
    expect(tl.shadowRoot!.textContent).toContain('Home is empty')
    expect(tl.shadowRoot!.querySelector('caribou-picture')!.getAttribute('name')).toBe('home')
    expect(tl.shadowRoot!.querySelector('a.find')!.getAttribute('href')).toBe('/search')
  })

  it('shows the empty notice for an empty initial page', async () => {
    const tl = await mount('local', asInitial([]))
    expect(tl.shadowRoot!.textContent).toContain('No posts yet.')
    expect(tl.shadowRoot!.querySelector('caribou-picture')).toBeNull()
    expect(tl.shadowRoot!.querySelector('ul')).toBeNull()
    expect(sentinel(tl)).toBeNull()
  })

  it('says "No bookmarks yet." for an empty bookmarks list', async () => {
    const tl = document.createElement('caribou-timeline') as CaribouTimeline
    tl.kind = 'bookmarks'
    document.body.appendChild(tl)
    await tl.updateComplete
    expect(tl.shadowRoot!.textContent).toContain('Loading your bookmarks…')
    await new Promise((r) => setTimeout(r, 0))
    await settle(tl)
    expect(tl.shadowRoot!.textContent).toContain('No bookmarks yet.')
    expect(tl.shadowRoot!.textContent).not.toContain('No posts yet')
  })

  it('shows the store error as an alert in place of an empty list', async () => {
    const tl = await mount('home', asInitial([]))
    ;(storeOf(tl).error as Writable<unknown>).value = { message: 'upstream 503' }
    await settle(tl)
    const alert = tl.shadowRoot!.querySelector('[role="alert"]')!
    expect(alert.textContent!.trim()).toBe('upstream 503')
    expect(tl.shadowRoot!.querySelector('ul')).toBeNull()
  })

  it('offers Retry when the first page fails', async () => {
    const tl = await mount('home', asInitial([]))
    const store = storeOf(tl)
    const retry = vi.spyOn(store, 'retry').mockResolvedValue()
    ;(store.error as Writable<unknown>).value = { message: 'upstream 503' }
    await settle(tl)
    const button = tl.shadowRoot!.querySelector('caribou-button[data-action="retry"]') as HTMLElement
    expect(button.textContent!.trim()).toBe('Retry')
    button.click()
    expect(retry).toHaveBeenCalledOnce()
  })

  it('reflects kind to an attribute', async () => {
    const tl = await mount('public', asInitial([]))
    expect(tl.getAttribute('kind')).toBe('public')
  })
})

// The screen of a forward from `/` (issue 142) stays until its timeline
// shows something.
describe('<caribou-timeline> — loading screen', () => {
  const splashDone = () => document.getElementById(SPLASH_ID)?.hasAttribute('data-done')
  // Settled within QUICK_MS of showing, the screen goes with no fade; these
  // tests look at the fade, so the screen showed a moment ago.
  const shownBefore = (to: string) => {
    const el = showSplash(to, Date.now() - 1000)
    el.dataset.shown = String(Date.now() - QUICK_MS)
    return el
  }
  afterEach(() => {
    document.getElementById(SPLASH_ID)?.remove()
    document.body.inert = false
  })

  it('stays while Home loads its first page, and goes when the load ends', async () => {
    shownBefore('/home')
    const tl = document.createElement('caribou-timeline') as CaribouTimeline
    tl.kind = 'home'
    document.body.appendChild(tl)
    await tl.updateComplete
    expect(tl.shadowRoot!.textContent).toContain('Loading your timeline…')
    expect(splashDone()).toBe(false)
    // No client → the load resolves empty: the empty notice shows.
    await new Promise((r) => setTimeout(r, 0))
    await settle(tl)
    expect(tl.shadowRoot!.textContent).toContain('Home is empty')
    expect(splashDone()).toBe(true)
  })

  it('goes when the timeline shows posts', async () => {
    shownBefore('/local')
    await mount('local', asInitial([mkStatus('s0')]))
    expect(splashDone()).toBe(true)
  })

  it('goes when the first page fails, with the error and Retry on screen', async () => {
    signIn()
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
    shownBefore('/home')
    const tl = document.createElement('caribou-timeline') as CaribouTimeline
    tl.kind = 'home'
    document.body.appendChild(tl)
    await tl.updateComplete
    expect(splashDone()).toBe(false)
    await vi.waitFor(async () => {
      await settle(tl)
      expect(tl.shadowRoot!.querySelector('[role="alert"]')?.textContent?.trim()).toBeTruthy()
    })
    expect(tl.shadowRoot!.querySelector('caribou-button[data-action="retry"]')).not.toBeNull()
    expect(tl.shadowRoot!.querySelector('ul')).toBeNull()
    expect(splashDone()).toBe(true)
  })

  it('is left alone by a timeline the forward did not go to', async () => {
    shownBefore('/home')
    await mount('local', asInitial([mkStatus('s0')]))
    expect(splashDone()).toBe(false)
  })
})

describe('<caribou-timeline> — older posts', () => {
  it('renders a query-only ?max_id= link to the page after the last status', async () => {
    const tl = await mount('local', asInitial([mkStatus('s0'), mkStatus('s1')], 's1'))
    const a = sentinel(tl)!
    expect(a.getAttribute('href')).toBe('?max_id=s1')
    expect(a.getAttribute('rel')).toBe('next')
    expect(a.textContent!.trim()).toBe('Older posts →')
  })

  // Seam 5: the cursor is opaque; the link carries it, not the last post id.
  it('puts the page cursor in the link, not the last status id', async () => {
    const tl = await mount('local', asInitial([mkStatus('s0'), mkStatus('s1')], 'tok:2026-11-05T10'))
    expect(sentinel(tl)!.getAttribute('href')).toBe('?max_id=tok%3A2026-11-05T10')
  })

  it('renders no link when the server said there is no next page', async () => {
    const tl = await mount('local', asInitial([mkStatus('s0')], null))
    expect(sentinel(tl)).toBeNull()
  })

  describe('signed in: the link pages in place', () => {
    beforeEach(() => { signIn() })

    it('swallows the click so the browser does not leave the page', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0')], 's0'))
      const click = new MouseEvent('click', { bubbles: true, cancelable: true })
      sentinel(tl)!.dispatchEvent(click)
      expect(click.defaultPrevented).toBe(true)
    })

    it('loads the next page when the link scrolls into view', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0')], 's0'))
      const io = FakeIntersectionObserver.instances.at(-1)!
      expect([...io.targets]).toEqual([sentinel(tl)])
      const loadMore = vi.spyOn(storeOf(tl), 'loadMore').mockResolvedValue()

      io.fire(false)
      expect(loadMore).not.toHaveBeenCalled()
      io.fire(true)
      expect(loadMore).toHaveBeenCalledTimes(1)
    })

    it('removes the link and stops observing when the timeline ends', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0')], 's0'))
      const io = FakeIntersectionObserver.instances.at(-1)!
      const store = storeOf(tl)
      // What the store does when the next page comes back empty.
      vi.spyOn(store, 'loadMore').mockImplementation(async () => {
        (store.hasMore as Writable<boolean>).value = false
      })
      io.fire(true)
      await new Promise((r) => setTimeout(r, 0))
      await settle(tl)
      expect(sentinel(tl)).toBeNull()
      expect(io.targets.size).toBe(0)
      expect(listItems(tl)).toHaveLength(1)
    })

    it('stops loading after a page fails, and Retry tries once more', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0')], 's0'))
      const io = FakeIntersectionObserver.instances.at(-1)!
      const store = storeOf(tl)
      let attempts = 0
      vi.spyOn(store, 'loadMore').mockImplementation(async () => {
        attempts++
        ;(store.error as Writable<unknown>).value = { message: 'offline' }
        ;(store.failedOp as Writable<unknown>).value = 'loadMore'
      })
      const retry = vi.spyOn(store, 'retry').mockImplementation(async () => {
        ;(store.error as Writable<unknown>).value = null
        ;(store.failedOp as Writable<unknown>).value = null
      })
      for (let i = 0; i < 3; i++) {
        io.fire(true)
        await new Promise((r) => setTimeout(r, 0))
        await settle(tl)
      }
      expect(attempts).toBe(1)
      expect(io.targets.size).toBe(0)
      expect(listItems(tl)).toHaveLength(1)

      const button = tl.shadowRoot!.querySelector('caribou-button[data-action="retry"]') as HTMLElement
      expect(button.textContent!.trim()).toBe('Retry')
      button.click()
      await settle(tl)
      expect(retry).toHaveBeenCalledOnce()
      expect([...io.targets]).toEqual([sentinel(tl)])
    })

    // The reader who scrolled to the end is looking at the bottom, not the
    // top: a failed older page shows its error and Retry there.
    it('shows a failed older page at the bottom, in place of the link', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0')], 's0'))
      const io = FakeIntersectionObserver.instances.at(-1)!
      const store = storeOf(tl)
      vi.spyOn(store, 'loadMore').mockImplementation(async () => {
        ;(store.error as Writable<unknown>).value = { message: 'offline' }
        ;(store.failedOp as Writable<unknown>).value = 'loadMore'
      })
      const retry = vi.spyOn(store, 'retry').mockImplementation(async () => {
        ;(store.error as Writable<unknown>).value = null
        ;(store.failedOp as Writable<unknown>).value = null
      })
      io.fire(true)
      await new Promise((r) => setTimeout(r, 0))
      await settle(tl)

      expect(sentinel(tl)).toBeNull()
      const failed = tl.shadowRoot!.querySelector('.failed')!
      expect(failed.previousElementSibling!.tagName).toBe('UL')
      expect(failed.querySelector('[role="alert"]')!.textContent).toBe('offline')
      ;(failed.querySelector('caribou-button[data-action="retry"]') as HTMLElement).click()
      await settle(tl)
      expect(retry).toHaveBeenCalledOnce()
      expect(tl.shadowRoot!.querySelector('.failed')).toBeNull()
      expect([...io.targets]).toEqual([sentinel(tl)])
    })

    // #108 item 1: a failed check at the top must not stop paging, or the
    // "Older posts" link does nothing until a check works.
    it('keeps the link working while a failed check shows at the top', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0')], 's0'))
      const io = FakeIntersectionObserver.instances.at(-1)!
      const store = storeOf(tl)
      ;(store.error as Writable<unknown>).value = { message: 'offline' }
      ;(store.failedOp as Writable<unknown>).value = 'poll'
      await settle(tl)
      expect(tl.shadowRoot!.querySelector('.failed')!.nextElementSibling!.tagName).toBe('CARIBOU-NEW-POSTS-BANNER')
      expect([...io.targets]).toEqual([sentinel(tl)])
      const loadMore = vi.spyOn(store, 'loadMore').mockResolvedValue()
      io.fire(true)
      expect(loadMore).toHaveBeenCalledOnce()
    })

    // #108 item 2: the reader pressed Retry from the keyboard. Focus must
    // not fall to the page while it runs, or after it works.
    it('keeps Retry focused and busy while it runs, then focuses the first new post', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0')], 's0'))
      const io = FakeIntersectionObserver.instances.at(-1)!
      const store = storeOf(tl)
      vi.spyOn(store, 'loadMore').mockImplementation(async () => {
        ;(store.error as Writable<unknown>).value = { message: 'offline' }
        ;(store.failedOp as Writable<unknown>).value = 'loadMore'
      })
      let finish!: () => void
      vi.spyOn(store, 'retry').mockImplementation(async () => {
        ;(store.error as Writable<unknown>).value = null
        ;(store.failedOp as Writable<unknown>).value = null
        await new Promise<void>((r) => { finish = r })
        // What a working older page does: one more post at the end.
        statusCache.value = new Map([...statusCache.value, ['older', mkStatus('older') as never]])
        ;(store.statusIds as Writable<string[]>).value = ['s0', 'older']
      })
      io.fire(true)
      await new Promise((r) => setTimeout(r, 0))
      await settle(tl)

      const button = tl.shadowRoot!.querySelector('caribou-button[data-action="retry"]') as HTMLElement & { loading: boolean }
      button.focus()
      expect(tl.shadowRoot!.activeElement).toBe(button)
      button.click()
      await settle(tl)
      expect(tl.shadowRoot!.querySelector('caribou-button[data-action="retry"]')).toBe(button)
      expect(button.loading).toBe(true)
      expect(tl.shadowRoot!.activeElement).toBe(button)

      finish()
      await new Promise((r) => setTimeout(r, 0))
      await settle(tl)
      expect(button.isConnected).toBe(false)
      const focused = tl.shadowRoot!.activeElement!
      expect(focused).toBe(listItems(tl)[1])
      expect(focused.querySelector('caribou-status-card')!.getAttribute('data-status-id')).toBe('older')
      expect(document.activeElement).toBe(tl)
    })

    // Review of #139: Retry fails again. The same button keeps focus, and
    // the alert changes, so a screen reader hears the failure again.
    it('keeps the same focused button when Retry fails again, and announces it again', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0')], 's0'))
      const io = FakeIntersectionObserver.instances.at(-1)!
      const store = storeOf(tl)
      const failOlder = () => {
        ;(store.error as Writable<unknown>).value = { message: 'offline' }
        ;(store.failedOp as Writable<unknown>).value = 'loadMore'
      }
      vi.spyOn(store, 'loadMore').mockImplementation(async () => { failOlder() })
      let finish!: () => void
      vi.spyOn(store, 'retry').mockImplementation(async () => {
        ;(store.error as Writable<unknown>).value = null
        ;(store.failedOp as Writable<unknown>).value = null
        await new Promise<void>((r) => { finish = r })
        failOlder()
      })
      io.fire(true)
      await new Promise((r) => setTimeout(r, 0))
      await settle(tl)

      const button = tl.shadowRoot!.querySelector('caribou-button[data-action="retry"]') as HTMLElement & { loading: boolean }
      const alert = () => tl.shadowRoot!.querySelector('[role="alert"]')!
      button.focus()
      button.click()
      await settle(tl)
      // While it runs the alert is empty, so the next failure is new text.
      expect(alert().textContent).toBe('')

      finish()
      await new Promise((r) => setTimeout(r, 0))
      await settle(tl)
      expect(tl.shadowRoot!.querySelector('caribou-button[data-action="retry"]')).toBe(button)
      expect(button.isConnected).toBe(true)
      expect(button.loading).toBe(false)
      expect(tl.shadowRoot!.activeElement).toBe(button)
      expect(alert().textContent).toBe('offline')
    })

    it('runs Retry for an error with an empty message', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0')], 's0'))
      const store = storeOf(tl)
      ;(store.error as Writable<unknown>).value = { message: '' }
      ;(store.failedOp as Writable<unknown>).value = 'poll'
      const retry = vi.spyOn(store, 'retry').mockResolvedValue()
      await settle(tl)
      ;(tl.shadowRoot!.querySelector('caribou-button[data-action="retry"]') as HTMLElement).click()
      expect(retry).toHaveBeenCalledOnce()
    })

    it('focuses the new-posts button when a Retry at the top brings new posts', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0')], 's0'))
      const store = storeOf(tl)
      ;(store.error as Writable<unknown>).value = { message: 'offline' }
      ;(store.failedOp as Writable<unknown>).value = 'poll'
      vi.spyOn(store, 'retry').mockImplementation(async () => {
        ;(store.error as Writable<unknown>).value = null
        ;(store.failedOp as Writable<unknown>).value = null
        store._testOnlyPrepend(asStatuses([mkStatus('s1')]))
      })
      await settle(tl)
      const button = tl.shadowRoot!.querySelector('caribou-button[data-action="retry"]') as HTMLElement
      button.focus()
      button.click()
      await new Promise((r) => setTimeout(r, 0))
      await settle(tl)
      expect(tl.shadowRoot!.activeElement).toBe(banner(tl))
      expect(banner(tl).shadowRoot!.activeElement).toBe(bannerButton(tl))
    })

    it('focuses the top of the list after a Retry at the top works', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0')], 's0'))
      const store = storeOf(tl)
      ;(store.error as Writable<unknown>).value = { message: 'offline' }
      ;(store.failedOp as Writable<unknown>).value = 'poll'
      vi.spyOn(store, 'retry').mockImplementation(async () => {
        ;(store.error as Writable<unknown>).value = null
        ;(store.failedOp as Writable<unknown>).value = null
      })
      await settle(tl)
      const button = tl.shadowRoot!.querySelector('caribou-button[data-action="retry"]') as HTMLElement
      button.focus()
      button.click()
      await new Promise((r) => setTimeout(r, 0))
      await settle(tl)
      expect(tl.shadowRoot!.activeElement).toBe(tl.shadowRoot!.querySelector('ul'))
    })

    it('observes the link again after a page loads, so a short page keeps loading', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0')], 's0'))
      const io = FakeIntersectionObserver.instances.at(-1)!
      const link = sentinel(tl)!
      const store = storeOf(tl)
      vi.spyOn(store, 'loadMore').mockImplementation(async () => {
        store._testOnlyPrepend(asStatuses([mkStatus('older')]))
        store.applyNewPosts()
      })
      expect(io.observeCalls).toBe(1)

      io.fire(true)
      await new Promise((r) => setTimeout(r, 0))
      await settle(tl)

      expect(sentinel(tl)).toBe(link)
      expect(io.observeCalls).toBe(2)
      expect([...io.targets]).toEqual([link])
    })

    it('stops observing when disconnected', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0')], 's0'))
      const io = FakeIntersectionObserver.instances.at(-1)!
      tl.remove()
      expect(io.targets.size).toBe(0)
    })

    it('hands the link back to the browser when the user signs out', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0')], 's0'))
      const io = FakeIntersectionObserver.instances.at(-1)!
      activeUserKey.value = null
      await settle(tl)
      expect(io.targets.size).toBe(0)
      const click = new MouseEvent('click', { bubbles: true, cancelable: true })
      sentinel(tl)!.dispatchEvent(click)
      expect(click.defaultPrevented).toBe(false)
    })
  })

  // Browsing /local or /public with the instance cookie only. The store has
  // no client, so in-place paging would fetch nothing, read that as the end
  // of the timeline, and remove the link. It must stay a real link to the
  // next server-rendered page.
  describe('no signed-in client: the link stays a plain link', () => {
    it('does not watch the link for scrolling', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0')], 's0'))
      expect(sentinel(tl)).not.toBeNull()
      const observed = FakeIntersectionObserver.instances.flatMap((io) => [...io.targets])
      expect(observed).toEqual([])
    })

    it('lets the browser follow the click', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0')], 's0'))
      const loadMore = vi.spyOn(storeOf(tl), 'loadMore')
      const click = new MouseEvent('click', { bubbles: true, cancelable: true })
      sentinel(tl)!.dispatchEvent(click)
      expect(click.defaultPrevented).toBe(false)
      expect(loadMore).not.toHaveBeenCalled()
    })

    it('keeps the link after the page settles', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0'), mkStatus('s1')], 's1'))
      await new Promise((r) => setTimeout(r, 0))
      await settle(tl)
      expect(sentinel(tl)!.getAttribute('href')).toBe('?max_id=s1')
    })

    it('starts paging in place once a user is signed in', async () => {
      const tl = await mount('local', asInitial([mkStatus('s0')], 's0'))
      signIn()
      await settle(tl)
      const io = FakeIntersectionObserver.instances.at(-1)!
      expect([...io.targets]).toEqual([sentinel(tl)])
    })
  })
})

describe('<caribou-timeline> — revisit', () => {
  it('shows the kept list at once and does not fetch it again', async () => {
    const first = await mount('local', asInitial([mkStatus('b'), mkStatus('a')], 'a'))
    const store = storeOf(first)
    first.remove()
    const load = vi.spyOn(store, 'load')
    const again = await mount('local', null)
    expect(storeOf(again)).toBe(store)
    expect(listItems(again).map((li) => li.firstElementChild!.getAttribute('data-status-id'))).toEqual(['b', 'a'])
    expect(load).not.toHaveBeenCalled()
  })

  it('a feed from another server stays out of the cache, and its link is plain (#411)', async () => {
    signIn()
    const shell = (instance: string) => {
      const el = document.createElement('caribou-app-shell')
      el.setAttribute('instance', instance)
      document.body.append(el)
      return el
    }
    const other = await mount('local', asInitial([mkStatus('b')], 'b'), shell('other.example'))
    expect(listItems(other)).toHaveLength(1)
    expect(statusCache.value.size).toBe(0)
    let hijacked = true
    document.body.addEventListener('click', (e) => { hijacked = e.defaultPrevented; e.preventDefault() }, { once: true })
    sentinel(other)!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }))
    expect(hijacked).toBe(false)
    // The reader's own server has its own list.
    const own = await mount('local', asInitial([mkStatus('b')], 'b'), shell('example.social'))
    expect(storeOf(own)).not.toBe(storeOf(other))
    expect(statusCache.value.has('b')).toBe(true)
  })

  it('puts posts from fresh page data in the banner and leaves the list alone', async () => {
    const tl = await mount('local', asInitial([mkStatus('b'), mkStatus('a')], 'a'))
    tl.initial = asInitial([mkStatus('c'), mkStatus('b'), mkStatus('a')], 'a')
    await settle(tl)
    expect(listItems(tl)).toHaveLength(2)
    expect(bannerButton(tl)!.textContent!.trim()).toBe('1 new post')
  })

  it('checks for newer posts on a revisit when signed in', async () => {
    signIn()
    const first = await mount('home', asInitial([mkStatus('a')]))
    const store = storeOf(first)
    first.remove()
    const refresh = vi.spyOn(store, 'refresh').mockResolvedValue()
    const outlet = document.createElement('litro-outlet')
    outlet.setAttribute('data-litro-settled', '')
    document.body.append(outlet)
    await mount('home', null, outlet)
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('does not check again while a full page load is still settling', async () => {
    signIn()
    const first = await mount('home', asInitial([mkStatus('a')]))
    const refresh = vi.spyOn(storeOf(first), 'refresh').mockResolvedValue()
    await mount('home', null)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('starts empty again after the active account changes', async () => {
    signIn()
    const first = await mount('home', asInitial([mkStatus('a')]))
    first.remove()
    activeUserKey.value = null
    const again = await mount('home', asInitial([mkStatus('z')]))
    expect(storeOf(again)).not.toBe(storeOf(first))
    expect(listItems(again).map((li) => li.firstElementChild!.getAttribute('data-status-id'))).toEqual(['z'])
  })

  it('does not keep a store filled from an older page', async () => {
    history.replaceState(null, '', '/local?max_id=5')
    const older = await mount('local', asInitial([mkStatus('4'), mkStatus('3')], '3'))
    older.remove()
    history.replaceState(null, '', '/local')
    const first = await mount('local', asInitial([mkStatus('10'), mkStatus('9')], '9'))
    expect(listItems(first).map((li) => li.firstElementChild!.getAttribute('data-status-id'))).toEqual(['10', '9'])
    expect(bannerButton(first)).toBeNull()
  })

  it('keeps the list on screen when a check fails, with the error above it', async () => {
    const tl = await mount('local', asInitial([mkStatus('a')]))
    ;(storeOf(tl).error as unknown as Writable<{ message: string } | null>).value = { message: 'offline' }
    await settle(tl)
    expect(tl.shadowRoot!.querySelector('[role="alert"]')!.textContent).toBe('offline')
    expect(listItems(tl)).toHaveLength(1)
  })

  it('does not keep the bookmarks timeline', async () => {
    const first = await mount('bookmarks', asInitial([mkStatus('a')]))
    first.remove()
    const again = await mount('bookmarks', asInitial([mkStatus('a')]))
    expect(storeOf(again)).not.toBe(storeOf(first))
  })

  it('fills a kept empty timeline with paging from the fresh page data', async () => {
    const tl = await mount('public', asInitial([]))
    const offer = vi.spyOn(storeOf(tl), 'offer')
    tl.initial = asInitial([mkStatus('n')], 'n')
    await settle(tl)
    expect(offer).toHaveBeenCalledWith(expect.anything(), 'n')
  })
})

// #251 review: `/tags/<tag>` and `/tags/<tag>?net=bsky` are two lists.
describe('<caribou-timeline> — a Bluesky hashtag', () => {
  async function mountTag(net: string, initial: TimelineInitial | null) {
    const tl = document.createElement('caribou-timeline') as CaribouTimeline
    tl.kind = 'hashtag'
    tl.tag = 'cats'
    tl.net = net
    tl.initial = initial
    document.body.appendChild(tl)
    await settle(tl)
    return tl
  }
  const ids = (tl: CaribouTimeline) => listItems(tl).map((li) => li.firstElementChild!.getAttribute('data-status-id'))

  it('keeps the Mastodon and the Bluesky list of one tag apart, each with its own cursor', async () => {
    const mastodon = await mountTag('', asInitial([mkStatus('m1')], 'M2'))
    mastodon.remove()
    const bluesky = await mountTag('bsky', asInitial([mkStatus('b1')], 'B2'))
    expect(storeOf(bluesky)).not.toBe(storeOf(mastodon))
    expect(ids(bluesky)).toEqual(['b1'])
    expect(storeOf(bluesky).nextCursor.value).toBe('B2')
    bluesky.remove()
    // And back: each one finds its own kept list.
    const again = await mountTag('', null)
    expect(storeOf(again)).toBe(storeOf(mastodon))
    expect(ids(again)).toEqual(['m1'])
    const bskyAgain = await mountTag('bsky', null)
    expect(storeOf(bskyAgain)).toBe(storeOf(bluesky))
  })

  it('keeps `net=bsky` in the older-posts link', async () => {
    const tl = await mountTag('bsky', asInitial([mkStatus('b1')], 'B2'))
    expect(sentinel(tl)!.getAttribute('href')).toBe('?net=bsky&max_id=B2')
    const mastodon = await mountTag('', asInitial([mkStatus('m1')], 'M2'))
    expect(sentinel(mastodon)!.getAttribute('href')).toBe('?max_id=M2')
  })
})

describe('<caribou-timeline> — a list', () => {
  async function mountList(id: string, initial: TimelineInitial | null) {
    const tl = document.createElement('caribou-timeline') as CaribouTimeline
    tl.kind = 'list'
    tl.list = id
    tl.initial = initial
    document.body.appendChild(tl)
    await settle(tl)
    return tl
  }

  it('keeps one store per list', async () => {
    const first = await mountList('3', asInitial([mkStatus('a')]))
    const store = storeOf(first)
    first.remove()
    const again = await mountList('3', null)
    expect(storeOf(again)).toBe(store)
    const other = await mountList('4', asInitial([mkStatus('b')]))
    expect(storeOf(other)).not.toBe(store)
  })

  it('says the list has no posts yet', async () => {
    const tl = await mountList('5', asInitial([]))
    expect(tl.shadowRoot!.textContent).toContain('No posts in this list yet.')
  })

  it('filters its cards in the home context, as Mastodon does', async () => {
    const tl = await mountList('6', asInitial([mkStatus('a')]))
    expect(tl.shadowRoot!.querySelector('caribou-status-card')!.getAttribute('filter-context')).toBe('home')
  })
})

describe('keyboard focus rule 3', () => {
  it('applying a focused banner focuses the resulting list', async () => {
    const tl = await mount('home', asInitial([mkStatus('old')]))
    storeOf(tl)._testOnlyPrepend(asStatuses([mkStatus('new')]))
    await settle(tl)
    const host = bannerButton(tl)!
    host.shadowRoot!.querySelector<HTMLElement>('button')!.focus()
    host.click()
    await settle(tl)
    expect(tl.shadowRoot!.activeElement).toBe(tl.shadowRoot!.querySelector('ul'))
  })

  it('applying while another control is focused preserves that focus', async () => {
    const tl = await mount('home', asInitial([mkStatus('old')]))
    storeOf(tl)._testOnlyPrepend(asStatuses([mkStatus('new')]))
    await settle(tl)
    const other = document.createElement('button')
    document.body.append(other)
    other.focus()
    bannerButton(tl)!.click()
    await settle(tl)
    expect(document.activeElement).toBe(other)
  })
})
