import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  activeClient, activeUserKey, clearKeptAlive, homePlace, moveHomePlace, noteFirstHomeVisit, statusCache, updatePrefs, users, type TimelineStore,
} from '@beatzball/caribou-state'
import { mastodonTimelineOrder } from '@beatzball/caribou-mastodon-client'
import '../caribou-timeline.js'
import type { CaribouTimeline, TimelineInitial, TimelineKind } from '../caribou-timeline.js'
import { sizeText } from '../caribou-feed-size.js'
import { readingSeconds } from '../_home-visit.js'

const alice = 'alice@example.social' as NonNullable<typeof activeUserKey.value>
const order = mastodonTimelineOrder('home')
// Noon: just after midnight, posts of the last hours are from yesterday, and the page offers "Start from today".
const NOW = new Date().setHours(12, 0, 0, 0)
const mk = (id: number, minutesAgo = 100 - id, who = String(id % 3)) => ({
  id: String(id), content: `<p>post ${id}</p>`, createdAt: new Date(NOW - minutesAgo * 60_000).toISOString(),
  account: { id: who, acct: `a${who}`, username: `a${who}`, displayName: `A${who}`, avatar: '', avatarStatic: '' },
  inReplyToId: null,
})
type Fixture = ReturnType<typeof mk>
const page = (statuses: Fixture[], nextCursor: string | null = null) => ({ statuses, nextCursor }) as unknown as TimelineInitial

class FakeIo {
  static all: FakeIo[] = []
  targets = new Set<Element>()
  constructor(private cb: (e: IntersectionObserverEntry[]) => void) { FakeIo.all.push(this) }
  observe(el: Element) { this.targets.add(el) }
  unobserve(el: Element) { this.targets.delete(el) }
  disconnect() { this.targets.clear() }
  static see(sel: string) {
    for (const io of FakeIo.all) for (const t of io.targets) if (t.matches(sel)) io.cb([{ target: t, isIntersecting: true } as unknown as IntersectionObserverEntry])
  }
}

async function settle(tl: CaribouTimeline) {
  for (let i = 0; i < 5; i++) { while (!(await tl.updateComplete)) { /* pending */ } await new Promise((r) => setTimeout(r)) }
}
async function mount(initial: TimelineInitial, kind: TimelineKind = 'home') {
  const tl = document.createElement('caribou-timeline') as CaribouTimeline
  tl.kind = kind
  tl.initial = initial
  document.body.append(tl)
  await settle(tl)
  return tl
}
const rows = (tl: CaribouTimeline) => Array.from(tl.shadowRoot!.querySelectorAll('ul > li')).map((li) =>
  li.hasAttribute('data-end') ? 'end' : li.hasAttribute('data-quiet') ? li.textContent : li.querySelector('caribou-status-card')!.getAttribute('data-status-id'))
const sizeOf = (tl: CaribouTimeline) => tl.shadowRoot!.querySelector('caribou-feed-size')?.shadowRoot!.textContent!.replace(/\s+/g, ' ').replace(' Oldest first', '').trim() ?? null
const button = (tl: CaribouTimeline, host: string, action: string) =>
  tl.shadowRoot!.querySelector(host)?.shadowRoot!.querySelector<HTMLElement>(`[data-action="${action}"]`) ?? null
const storeOf = (tl: CaribouTimeline) => (tl as unknown as { store: TimelineStore }).store
// The last visit is long over.
const readTo = (id: number) => moveHomePlace(alice, [mk(id)] as never, order, NOW - 864e5)

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  document.body.replaceChildren()
  localStorage.clear()
  clearKeptAlive()
  statusCache.value = new Map()
  FakeIo.all = []
  vi.stubGlobal('IntersectionObserver', FakeIo)
  vi.stubGlobal('fetch', () => Promise.reject(new Error('no network in this test')))
  users.value = new Map([[alice, {
    userKey: alice, server: 'example.social', token: 'T', generation: 'G', vapidKey: '', createdAt: 1, account: {} as never,
  }]])
  activeUserKey.value = alice
})
afterEach(() => {
  document.body.replaceChildren()
  activeUserKey.value = null
  users.value = new Map()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Home ends', () => {
  it('a first visit has no end, says so, and stores the top as the place', async () => {
    const tl = await mount(page([mk(3), mk(2)]))
    expect(rows(tl)).toEqual(['3', '2'])
    expect(sizeOf(tl)).toContain('Home has an end')
    expect(button(tl, 'caribou-feed-size', 'start-from-today')).not.toBeNull()
    expect(homePlace(alice)?.id).toBe('3')
  })

  it('after a first visit, its mark is a line in the list and hides nothing', async () => {
    noteFirstHomeVisit(alice, mk(3) as never, NOW - 864e5)
    const tl = await mount(page([mk(5), mk(4), mk(3), mk(2)], '2'))
    expect(rows(tl)).toEqual(['5', '4', 'end', '3', '2'])
    expect(sizeOf(tl)).toContain('2 posts since your first visit')
    expect(tl.shadowRoot!.querySelector('caribou-feed-end')!.shadowRoot!.textContent).toContain('Older posts follow.')
    expect(tl.shadowRoot!.querySelector('a[data-sentinel]')).not.toBeNull()
    expect(homePlace(alice)?.first).toBe(true)
    FakeIo.see('[data-end]')
    expect(homePlace(alice)).toMatchObject({ id: '5' })
    expect(homePlace(alice)?.first).toBeUndefined()
  })

  it('counts what is new, ends there, and keeps older posts behind the button', async () => {
    readTo(3)
    const tl = await mount(page([mk(5), mk(4), mk(3), mk(2)], '2'))
    expect(rows(tl)).toEqual(['5', '4', 'end'])
    expect(sizeOf(tl)).toBe('2 posts since you last caught up From 2 people, less than a minute.')
    expect(tl.shadowRoot!.querySelector('a[data-sentinel]')).toBeNull()
    button(tl, 'caribou-feed-end', 'show-older')!.click()
    await settle(tl)
    expect(rows(tl)).toEqual(['5', '4', 'end', '3', '2'])
    expect(tl.shadowRoot!.querySelector('a[data-sentinel]')).not.toBeNull()
    expect(tl.shadowRoot!.activeElement).toBe(tl.shadowRoot!.querySelectorAll('ul > li')[3])
  })

  it('moves the place only when the end is on the screen', async () => {
    readTo(3)
    const tl = await mount(page([mk(5), mk(4), mk(3)]))
    expect(homePlace(alice)?.id).toBe('3')
    FakeIo.see('[data-end]')
    expect(homePlace(alice)?.id).toBe('5')
    expect(rows(tl)).toEqual(['5', '4', 'end'])
  })

  it('new posts wait, and on Apply the end goes under them when the rest is read', async () => {
    readTo(3)
    const tl = await mount(page([mk(5), mk(4), mk(3)]))
    FakeIo.see('[data-end]')
    storeOf(tl)._testOnlyPrepend([mk(6)] as never)
    await settle(tl)
    expect(rows(tl)).toEqual(['5', '4', 'end'])
    tl.shadowRoot!.querySelector('caribou-new-posts-banner')!.dispatchEvent(new CustomEvent('apply-new-posts'))
    await settle(tl)
    expect(rows(tl)).toEqual(['6', 'end'])
    FakeIo.see('[data-end]')
    expect(homePlace(alice)?.id).toBe('6')
  })

  it('on Apply, unread posts stay above the end', async () => {
    readTo(3)
    const tl = await mount(page([mk(5), mk(4), mk(3)]))
    storeOf(tl)._testOnlyPrepend([mk(6)] as never)
    await settle(tl)
    tl.shadowRoot!.querySelector('caribou-new-posts-banner')!.dispatchEvent(new CustomEvent('apply-new-posts'))
    await settle(tl)
    expect(rows(tl)).toEqual(['6', '5', '4', 'end'])
  })

  it('says so when nothing is new', async () => {
    readTo(5)
    const tl = await mount(page([mk(5), mk(4)]))
    expect(rows(tl)).toEqual(['end'])
    expect(sizeOf(tl)).toBeNull()
    expect(tl.shadowRoot!.querySelector('caribou-feed-end')!.shadowRoot!.textContent).toContain('Nothing new since you last caught up.')
  })

  it('says "at least" until the end is found', async () => {
    readTo(1)
    const tl = await mount(page([mk(5), mk(4)], '4'))
    expect(sizeOf(tl)).toMatch(/^At least 2 posts since you last caught up( Start from today)?$/)
    expect(rows(tl)).toEqual(['5', '4'])
  })

  it('"Start from today" ends at midnight, and focus stays in the list', async () => {
    readTo(1)
    const old = mk(4, 60 * 24 * 2)
    const tl = await mount(page([mk(6, 0), old, mk(3, 60 * 24 * 3)], '3'))
    button(tl, 'caribou-feed-size', 'start-from-today')!.click()
    await settle(tl)
    expect(rows(tl)).toEqual(['6', 'end'])
    expect(sizeOf(tl)).toBe('1 post today From 1 person, less than a minute.')
    expect(tl.shadowRoot!.activeElement?.tagName).toBe('LI')
    expect(button(tl, 'caribou-feed-size', 'start-from-today')).toBeNull()
  })

  it('a post that a filter hides is not counted', async () => {
    readTo(3)
    const hidden = { ...mk(5), filtered: [{ filter: { title: 'x', context: ['home'], filterAction: 'hide' }, keywordMatches: [], statusMatches: [] }] }
    const tl = await mount(page([hidden as never, mk(4), mk(3)]))
    expect(sizeOf(tl)).toContain('1 post since you last caught up From 1 person')
  })

  it('turned off in Settings, Home is as before, and on again it ends', async () => {
    readTo(3)
    updatePrefs(alice, { homeEnds: false })
    const tl = await mount(page([mk(5), mk(4), mk(3), mk(2)], '2'))
    expect(rows(tl)).toEqual(['5', '4', '3', '2'])
    expect(sizeOf(tl)).toBeNull()
    expect(tl.shadowRoot!.querySelector('a[data-sentinel]')).not.toBeNull()
    expect(homePlace(alice)?.id).toBe('3')
    // Home again in the same tab, from the kept store.
    tl.remove()
    updatePrefs(alice, { homeEnds: true })
    const again = await mount(null as never)
    expect(rows(again)).toEqual(['5', '4', 'end'])
  })

  it('quiet hours have a line, but not beside the end', async () => {
    readTo(3)
    const h = 60
    const tl = await mount(page([mk(6, 0), mk(5, 5 * h), mk(3, 10 * h), mk(2, 11 * h), mk(1, 15 * h)]))
    expect(rows(tl)).toEqual(['6', 'No posts here for 5 hours', '5', 'end'])
    button(tl, 'caribou-feed-end', 'show-older')!.click()
    await settle(tl)
    expect(rows(tl)).toEqual(['6', 'No posts here for 5 hours', '5', 'end', '3', '2', 'No posts here for 4 hours', '1'])
    expect(tl.shadowRoot!.activeElement?.querySelector('caribou-status-card')?.getAttribute('data-status-id')).toBe('3')
  })

  it.each([['local', true], ['public', true], ['list', true], ['hashtag', false], ['bookmarks', false], ['feed', false]] as const)(
    'quiet hours on %s: %s', async (kind, quiet) => {
      const tl = await mount(page([mk(6, 0), mk(5, 300)]), kind)
      expect(rows(tl)).toEqual(quiet ? ['6', 'No posts here for 5 hours', '5'] : ['6', '5'])
    })

  it('does not end before the posts that were read ahead showed, when no page is left to ask for', async () => {
    readTo(5)
    const fetched = vi.spyOn(activeClient.value!, 'fetchTimeline').mockImplementation(async (_kind, params) =>
      Object.assign(params?.cursor ? [6, 5, 4, 3].map((id) => mk(id)) : [], { nextCursor: null }) as never)
    const older = () => fetched.mock.calls.map(([, params]) => params?.cursor).filter((c) => c !== undefined)
    const tl = await mount(page([mk(9), mk(8), mk(7)], '7'))
    expect(sizeOf(tl)).toContain('4 posts since you last caught up')
    expect(rows(tl)).toEqual(['9', '8', '7'])
    expect(tl.shadowRoot!.querySelector('a[data-sentinel]')!.getAttribute('href')).toBe('?')
    FakeIo.see('[data-end]')
    expect(homePlace(alice)?.id).toBe('5')
    FakeIo.see('a[data-sentinel]')
    await settle(tl)
    expect(rows(tl)).toEqual(['9', '8', '7', '6', 'end'])
    FakeIo.see('[data-end]')
    expect(homePlace(alice)?.id).toBe('9')
    button(tl, 'caribou-feed-end', 'show-older')!.click()
    await settle(tl)
    expect(rows(tl)).toEqual(['9', '8', '7', '6', 'end', '5', '4', '3'])
    expect(tl.shadowRoot!.querySelector('a[data-sentinel]')).toBeNull()
    expect(older()).toEqual(['7'])
  })

  it('more than one step of posts was read ahead: every step shows before the end', async () => {
    readTo(5)
    const down = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => from - i)
    const fetched = vi.spyOn(activeClient.value!, 'fetchTimeline').mockImplementation(async (_kind, params) =>
      Object.assign(params?.cursor ? down(37, 3).map((id) => mk(id)) : [], { nextCursor: null }) as never)
    const tl = await mount(page([mk(40), mk(39), mk(38)], '38'))
    const ids = (from: number, to: number) => down(from, to).map(String)
    expect(rows(tl)).toEqual(ids(40, 38))
    const watched = vi.spyOn(FakeIo.prototype, 'observe')
    FakeIo.see('a[data-sentinel]')
    await settle(tl)
    // The link can still be on the screen: it must be watched again.
    expect(watched).toHaveBeenCalledWith(tl.shadowRoot!.querySelector('a[data-sentinel]'))
    // The first 20 of the 35: the end is still further down.
    expect(rows(tl)).toEqual(ids(40, 18))
    FakeIo.see('[data-end]')
    expect(homePlace(alice)?.id).toBe('5')
    FakeIo.see('a[data-sentinel]')
    await settle(tl)
    expect(rows(tl)).toEqual([...ids(40, 6), 'end'])
    expect(fetched.mock.calls.filter(([, params]) => params?.cursor !== undefined)).toHaveLength(1)
  })

  it('oldest first turns the list, and the end stays last', async () => {
    readTo(3)
    const h = 60
    const tl = await mount(page([mk(6, 0), mk(5, 5 * h), mk(4, 6 * h), mk(3, 10 * h), mk(2, 11 * h)]))
    const choice = () => button(tl, 'caribou-feed-size', 'oldest-first')!
    expect(choice().getAttribute('pressed')).toBe('false')
    choice().click()
    await settle(tl)
    expect(choice().getAttribute('pressed')).toBe('true')
    expect(rows(tl)).toEqual(['4', '5', 'No posts here for 5 hours', '6', 'end'])
    button(tl, 'caribou-feed-end', 'show-older')!.click()
    await settle(tl)
    expect(rows(tl)).toEqual(['4', '5', 'No posts here for 5 hours', '6', 'end', '3', '2'])
    choice().click()
    await settle(tl)
    expect(rows(tl).slice(0, 4)).toEqual(['6', 'No posts here for 5 hours', '5', '4'])
  })

  it('oldest first, new posts follow the last one, and the next visit starts after what was passed', async () => {
    readTo(3)
    updatePrefs(alice, { homeOldest: true })
    const tl = await mount(page([mk(6), mk(5), mk(4), mk(3)]))
    expect(rows(tl)).toEqual(['4', '5', '6', 'end'])
    const li = tl.shadowRoot!.querySelectorAll<HTMLElement>('ul > li')
    const scrolled = async (tops: number[]) => {
      for (const [i, top] of tops.entries()) li[i]!.getBoundingClientRect = () => new DOMRect(0, top, 600, 100)
      dispatchEvent(new Event('scroll'))
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r)))
    }
    await scrolled([10, 110, 210, 5000])
    expect(homePlace(alice)?.id).toBe('3')
    await scrolled([-105, -5, 95, 5000])
    expect(homePlace(alice)?.id).toBe('4')
    storeOf(tl)._testOnlyPrepend([mk(7)] as never)
    await settle(tl)
    expect(rows(tl)).toEqual(['4', '5', '6', 'end'])
    const banner = tl.shadowRoot!.querySelector<HTMLElement>('caribou-new-posts-banner')!
    banner.shadowRoot!.querySelector('caribou-button')!.shadowRoot!.querySelector('button')!.focus()
    expect(tl.shadowRoot!.querySelector('ul')!.compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    banner.dispatchEvent(new CustomEvent('apply-new-posts'))
    await settle(tl)
    expect(rows(tl)).toEqual(['4', '5', '6', '7', 'end'])
    expect(tl.shadowRoot!.activeElement).toBe(tl.shadowRoot!.querySelectorAll('ul > li')[3])
    tl.remove()
    clearKeptAlive()
    expect(rows(await mount(page([mk(7), mk(6), mk(5), mk(4), mk(3)])))).toEqual(['5', '6', '7', 'end'])
  })

  it('oldest first, older posts open when the place is in a last page that names no next one', async () => {
    readTo(5)
    updatePrefs(alice, { homeOldest: true })
    vi.spyOn(activeClient.value!, 'fetchTimeline').mockImplementation(async (_kind, params) =>
      Object.assign(params?.cursor ? [6, 5, 4, 3].map((id) => mk(id)) : [], { nextCursor: null }) as never)
    const tl = await mount(page([mk(9), mk(8), mk(7)], '7'))
    expect(sizeOf(tl)).toContain('4 posts since you last caught up')
    expect(rows(tl)).toEqual(['6', '7', '8', '9', 'end'])
    button(tl, 'caribou-feed-end', 'show-older')!.click()
    await settle(tl)
    expect(rows(tl)).toEqual(['6', '7', '8', '9', 'end', '5', '4', '3'])
    expect(tl.shadowRoot!.activeElement?.querySelector('caribou-status-card')?.getAttribute('data-status-id')).toBe('5')
  })

  it('oldest first, all is read when the end is on the screen, but not because of a jump', async () => {
    readTo(3)
    updatePrefs(alice, { homeOldest: true })
    const tl = await mount(page([mk(6), mk(5), mk(4), mk(3)]))
    const li = tl.shadowRoot!.querySelectorAll<HTMLElement>('ul > li')
    const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)))
    ;(tl as unknown as { onTrailJump(e: unknown): void }).onTrailJump({ detail: '6' })
    for (const [i, top] of [-90, 10, 110, 210].entries()) li[i]!.getBoundingClientRect = () => new DOMRect(0, top, 600, 100)
    dispatchEvent(new Event('scroll'))
    await frame()
    expect(homePlace(alice)?.id).toBe('5')
    dispatchEvent(new Event('wheel'))
    await frame()
    expect(homePlace(alice)?.id).toBe('6')
  })

  it('oldest first, new posts that a filter hides do not send focus to the end', async () => {
    readTo(3)
    updatePrefs(alice, { homeOldest: true })
    const tl = await mount(page([mk(5), mk(4), mk(3)]))
    const hidden = { ...mk(6), filtered: [{ filter: { title: 'x', context: ['home'], filterAction: 'hide' }, keywordMatches: [], statusMatches: [] }] }
    storeOf(tl)._testOnlyPrepend([hidden] as never)
    await settle(tl)
    const banner = tl.shadowRoot!.querySelector<HTMLElement>('caribou-new-posts-banner')!
    banner.shadowRoot!.querySelector('caribou-button')!.shadowRoot!.querySelector('button')!.focus()
    banner.dispatchEvent(new CustomEvent('apply-new-posts'))
    await settle(tl)
    expect(rows(tl)).toEqual(['4', '5', 'end'])
    expect(tl.shadowRoot!.activeElement?.hasAttribute('data-end')).toBe(false)
  })

  it('oldest first, a new reply in a thread that shows is added, and no row goes', async () => {
    readTo(3)
    updatePrefs(alice, { homeOldest: true })
    const slice = (id: number, root: number) =>
      ({ ...mk(id), bluesky: { uri: `at://${id}`, ...(id === root ? {} : { replyRef: { root: { uri: `at://${root}` } } }) } })
    const tl = await mount(page([mk(5), slice(4, 4) as never, mk(3)]))
    expect(rows(tl)).toEqual(['4', '5', 'end'])
    storeOf(tl)._testOnlyPrepend([slice(6, 4)] as never)
    await settle(tl)
    tl.shadowRoot!.querySelector('caribou-new-posts-banner')!.dispatchEvent(new CustomEvent('apply-new-posts'))
    await settle(tl)
    const own = Array.from(tl.shadowRoot!.querySelectorAll('ul > li')).map((li) =>
      li.hasAttribute('data-end') ? 'end' : Array.from(li.querySelectorAll('caribou-status-card')).pop()!.getAttribute('data-status-id'))
    expect(own).toEqual(['4', '5', '6', 'end'])
  })

  it('other timelines have no end', async () => {
    readTo(3)
    const tl = await mount(page([mk(5), mk(4), mk(3), mk(2)]), 'local')
    expect(rows(tl)).toEqual(['5', '4', '3', '2'])
    expect(sizeOf(tl)).toBeNull()
  })
})

describe('the size line', () => {
  const size = { kind: 'exact' as const, posts: 29, people: 14, minutes: 4, since: 'end' as const, long: false }
  it('has words for each case', () => {
    expect(sizeText(size)).toEqual(['29 posts since you last caught up', 'From 14 people, about 4 minutes.'])
    expect(sizeText({ ...size, posts: 1, people: 1, minutes: 1 })).toEqual(['1 post since you last caught up', 'From 1 person, about 1 minute.'])
    expect(sizeText({ ...size, kind: 'more', posts: 60 })).toEqual(['At least 60 posts since you last caught up', ''])
    expect(sizeText({ ...size, kind: 'more', posts: 395, long: true })).toEqual(['At least 395 posts since you last caught up', 'That is a lot to read.'])
  })
  it('reads text, not markup, and a script with no spaces', () => {
    const s = (content: string) => readingSeconds({ content, mediaAttachments: [] } as never)
    expect(s('<p><a href="https://example.test/a b c">one</a></p>')).toBeCloseTo(3 + 60 / 220)
    expect(s(`<p>${'空'.repeat(440)}</p>`)).toBeCloseTo(63)
  })
})
