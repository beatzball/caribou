import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  activeClient, activeUserKey, clearKeptAlive, HOME_VISIT_MS, homePlace, moveHomePlace, noteFirstHomeVisit, startHomeAt, startHomeFromToday, statusCache, updatePrefs, users,
  type TimelineStore,
} from '@beatzball/caribou-state'
import { mastodonTimelineOrder } from '@beatzball/caribou-mastodon-client'
import '../caribou-timeline.js'
import type { CaribouTimeline, TimelineInitial, TimelineKind } from '../caribou-timeline.js'
import { leftText, sizeText } from '../caribou-feed-size.js'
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
// Puts the rows at these heights on the screen (NaN: hidden), and scrolls.
async function scrolled(tl: CaribouTimeline, tops: number[], type = 'scroll') {
  tl.shadowRoot!.querySelector('ul')!.getBoundingClientRect = () => new DOMRect(0, 0, 600, 500)
  const li = tl.shadowRoot!.querySelectorAll<HTMLElement>('ul > li')
  for (const [i, top] of tops.entries()) li[i]!.getBoundingClientRect = () => Number.isNaN(top) ? new DOMRect() : new DOMRect(0, top, 600, 100)
  dispatchEvent(new Event(type))
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r)))
  await settle(tl)
}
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
    expect(homePlace(alice)).toMatchObject({ id: '5' })
    expect(homePlace(alice)?.first).toBeUndefined()
  })

  it('counts what is new, ends there, and keeps older posts behind the button', async () => {
    readTo(3)
    const tl = await mount(page([mk(5), mk(4), mk(3), mk(2)], '2'))
    expect(rows(tl)).toEqual(['5', '4', 'end'])
    expect(sizeOf(tl)).toBe('2 posts since your last visit From 2 people, less than a minute.')
    expect(tl.shadowRoot!.querySelector('a[data-sentinel]')).toBeNull()
    button(tl, 'caribou-feed-end', 'show-older')!.click()
    await settle(tl)
    expect(rows(tl)).toEqual(['5', '4', 'end', '3', '2'])
    expect(tl.shadowRoot!.querySelector('a[data-sentinel]')).not.toBeNull()
    expect(tl.shadowRoot!.activeElement).toBe(tl.shadowRoot!.querySelectorAll('ul > li')[3])
  })

  it('the next visit ends at the top of this one, whether the end was reached or not', async () => {
    readTo(3)
    const tl = await mount(page([mk(5), mk(4), mk(3)]))
    expect(homePlace(alice)?.id).toBe('5')
    const again = async () => {
      document.body.replaceChildren()
      clearKeptAlive()
      return mount(page([mk(6), mk(5), mk(4), mk(3)]))
    }
    expect(rows(tl)).toEqual(['5', '4', 'end'])
    vi.setSystemTime(NOW + HOME_VISIT_MS - 1)
    expect(rows(await again())).toEqual(['6', '5', '4', 'end'])
    vi.setSystemTime(NOW + HOME_VISIT_MS)
    expect(rows(await again())).toEqual(['end'])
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
    // A page that stays open does not count on for ever.
    vi.setSystemTime(NOW + HOME_VISIT_MS)
    storeOf(tl)._testOnlyPrepend([mk(7)] as never)
    await settle(tl)
    tl.shadowRoot!.querySelector('caribou-new-posts-banner')!.dispatchEvent(new CustomEvent('apply-new-posts'))
    await settle(tl)
    expect(rows(tl)).toEqual(['7', 'end'])
  })

  it('a visit with nothing new is a visit: it uses up the mark of the first one', async () => {
    noteFirstHomeVisit(alice, mk(5) as never, NOW - 864e5)
    const again = async (posts: Fixture[], ms: number) => {
      document.body.replaceChildren()
      clearKeptAlive()
      vi.setSystemTime(NOW + ms)
      return mount(page(posts))
    }
    expect(rows(await again([mk(5), mk(4)], 0))).toEqual(['end', '5', '4'])
    expect(rows(await again([mk(6), mk(5), mk(4)], 1000))).toEqual(['6', 'end', '5', '4'])
    expect(rows(await again([mk(6), mk(5), mk(4)], HOME_VISIT_MS))).toEqual(['end'])
  })

  it.each([8, 20])('another tab went on to %i: this one hides no post it has not shown, and does not take the place back', async (further) => {
    readTo(3)
    const tl = await mount(page([mk(5), mk(4), mk(3)]))
    moveHomePlace(alice, [mk(further)] as never, order, NOW)
    vi.setSystemTime(NOW + HOME_VISIT_MS)
    storeOf(tl)._testOnlyPrepend([mk(9), mk(8), mk(7), mk(6)] as never)
    await settle(tl)
    tl.shadowRoot!.querySelector('caribou-new-posts-banner')!.dispatchEvent(new CustomEvent('apply-new-posts'))
    await settle(tl)
    expect(rows(tl)).toEqual(['9', '8', '7', '6', 'end'])
    if (further === 8) moveHomePlace(alice, [mk(20)] as never, order, NOW + HOME_VISIT_MS)
    button(tl, 'caribou-feed-size', 'oldest-first')!.click()
    await settle(tl)
    expect(rows(tl)).toEqual(['6', '7', '8', '9', 'end'])
    expect(homePlace(alice)?.id).toBe('20')
  })

  it('says so when nothing is new', async () => {
    readTo(5)
    const tl = await mount(page([mk(5), mk(4)]))
    expect(rows(tl)).toEqual(['end'])
    expect(sizeOf(tl)).toBeNull()
    expect(tl.shadowRoot!.querySelector('caribou-feed-end')!.shadowRoot!.textContent).toContain('Nothing new since your last visit.')
  })

  it('says "at least" until the end is found', async () => {
    readTo(1)
    const tl = await mount(page([mk(5), mk(4)], '4'))
    expect(sizeOf(tl)).toMatch(/^At least 2 posts since your last visit( Start from today)?$/)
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

  it('"Start from today" of another day is a place like any other, and today is offered again', async () => {
    startHomeFromToday(alice, NOW - 864e5)
    vi.spyOn(activeClient.value!, 'fetchTimeline').mockReturnValue(new Promise(() => {}))
    const tl = await mount(page([mk(6, 0), mk(5, 1)], '5'))
    expect(sizeOf(tl)).toContain('At least 2 posts since your last visit')
    expect(button(tl, 'caribou-feed-size', 'start-from-today')).not.toBeNull()
  })

  it('a post that a filter hides is not counted', async () => {
    readTo(3)
    const hidden = { ...mk(5), filtered: [{ filter: { title: 'x', context: ['home'], filterAction: 'hide' }, keywordMatches: [], statusMatches: [] }] }
    const tl = await mount(page([hidden as never, mk(4), mk(3)]))
    expect(sizeOf(tl)).toContain('1 post since your last visit From 1 person')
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
    expect(sizeOf(tl)).toContain('4 posts since your last visit')
    expect(rows(tl)).toEqual(['9', '8', '7'])
    expect(tl.shadowRoot!.querySelector('a[data-sentinel]')!.getAttribute('href')).toBe('?')
    FakeIo.see('a[data-sentinel]')
    await settle(tl)
    expect(rows(tl)).toEqual(['9', '8', '7', '6', 'end'])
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
    await scrolled(tl, [10, 110, 210, 5000])
    expect(homePlace(alice)?.id).toBe('3')
    await scrolled(tl, [-105, -5, 95, 5000])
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

  // 10 posts to a page, for ever: the end is further back than Home reads.
  // `late`: a post made long before the others.
  const endless = (late = 0) => vi.spyOn(activeClient.value!, 'fetchTimeline').mockImplementation(async (_kind, params) => {
    const top = Number(params?.cursor ?? 0)
    const list = top ? Array.from({ length: 10 }, (_, i) => mk(top - 1 - i, top - 1 - i === late ? 999_999 : 2000 - top)) : []
    return Object.assign(list, { nextCursor: top ? String(top - 10) : null }) as never
  })
  const manyRows = async (tl: CaribouTimeline) => { for (let i = 0; i < 10; i++) await settle(tl) }

  it.each(['by id (Mastodon)', 'in feed order (Bluesky)'])('oldest first with the end too far back starts at the oldest post it read, and says so: %s', async (how) => {
    moveHomePlace(alice, [mk(1, 99_999)] as never, order, NOW - 864e5)
    if (how.startsWith('in feed')) vi.spyOn(activeClient.value!, 'timelineOrder').mockReturnValue(null)
    const late = how.startsWith('in feed')
    endless(late ? 800 : 0)
    const tl = await mount(page([mk(1000, 0), mk(999, 1)], '999'))
    await manyRows(tl)
    expect(rows(tl)).toEqual(['1000', '999'])
    button(tl, 'caribou-feed-size', 'oldest-first')!.click()
    await manyRows(tl)
    // 102 posts, and 100 more for the press; the last one, 799, is with the older ones.
    expect(rows(tl).slice(0, 3)).toEqual(['800', '801', '802'])
    expect(sizeOf(tl)).toContain('At least 201 posts since you last caught up That is a lot, so this starts 201 posts back.')
    // Nothing is read yet: a skipped post is not lost.
    expect(homePlace(alice)?.id).toBe('1')
    ;(tl as unknown as { visit: { passed(id: string): void } }).visit.passed('800')
    expect(homePlace(alice)?.id).toBe('800')
    // Another tab, in the same posts, is further: 801 after 900 is no progress, whatever their times are.
    const at = (id: number) => ({ id: String(id), time: new Date(NOW - 864e5 * 30).toISOString() })
    startHomeAt(alice, at(900))
    ;(tl as unknown as { visit: { passed(id: string): void } }).visit.passed('801')
    expect(homePlace(alice)?.id).toBe('900')
    ;(tl as unknown as { visit: { passed(id: string): void } }).visit.passed('901')
    expect(homePlace(alice)?.id).toBe('901')
    button(tl, 'caribou-feed-size', 'oldest-first')!.click()
    await manyRows(tl)
    expect(rows(tl)).toEqual(['1000', '999'])
    expect(sizeOf(tl)).toContain('At least 302 posts since your last visit')
    expect(homePlace(alice)?.id).toBe('1000')
  })

  it('oldest first when older posts do not load: nothing is skipped, and Home says why', async () => {
    readTo(1)
    updatePrefs(alice, { homeOldest: true })
    vi.spyOn(activeClient.value!, 'fetchTimeline').mockImplementation(async (_kind, params) => {
      if (params?.cursor) throw new Error('down')
      return Object.assign([], { nextCursor: null }) as never
    })
    const tl = await mount(page([mk(9), mk(8)], '8'))
    await manyRows(tl)
    expect(rows(tl)).toEqual(['9', '8'])
    expect(sizeOf(tl)).toContain('Older posts did not load, so the newest are first.')
    expect(homePlace(alice)?.id).toBe('1')
  })

  it('oldest first works when the whole timeline is new', async () => {
    readTo(1)
    const tl = await mount(page([mk(9), mk(8), mk(7)]))
    button(tl, 'caribou-feed-size', 'oldest-first')!.click()
    await settle(tl)
    expect(rows(tl)).toEqual(['7', '8', '9', 'end'])
    expect(button(tl, 'caribou-feed-end', 'show-older')).toBeNull()
  })

  it('"Oldest first" pressed on a visit keeps its unread posts for a reload', async () => {
    readTo(3)
    const tl = await mount(page([mk(5), mk(4), mk(3)]))
    button(tl, 'caribou-feed-size', 'oldest-first')!.click()
    await settle(tl)
    expect(homePlace(alice)?.id).toBe('3')
    tl.remove()
    clearKeptAlive()
    expect(rows(await mount(page([mk(5), mk(4), mk(3)])))).toEqual(['4', '5', 'end'])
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
    ;(tl as unknown as { onTrailJump(e: unknown): void }).onTrailJump({ detail: '6' })
    await scrolled(tl, [-90, 10, 110, 210])
    expect(homePlace(alice)?.id).toBe('5')
    await scrolled(tl, [-90, 10, 110, 210], 'wheel')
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

  const apply = async (tl: CaribouTimeline, ...posts: Fixture[]) => {
    storeOf(tl)._testOnlyPrepend(posts as never)
    await settle(tl)
    tl.shadowRoot!.querySelector('caribou-new-posts-banner')!.dispatchEvent(new CustomEvent('apply-new-posts'))
    await settle(tl)
  }
  const title = (tl: CaribouTimeline) => tl.shadowRoot!.querySelector('caribou-feed-size')!.shadowRoot!.querySelector('h2')!.textContent
  const reload = (posts: Fixture[]) => {
    document.body.replaceChildren()
    clearKeptAlive()
    return mount(page(posts))
  }
  const seven = [mk(9), mk(8), mk(7), mk(6), mk(5), mk(4), mk(3)]

  it('the number goes down as the reader goes past posts, stays down after a reload, and no row goes', async () => {
    readTo(3)
    const tl = await mount(page(seven))
    expect(title(tl)).toBe('6 posts since your last visit')
    await scrolled(tl, [10, 110, 210, 310, 410, 510, 5000], 'wheel')
    expect(title(tl)).toBe('6 posts since your last visit')
    await scrolled(tl, [-205, -105, -5, 95, 195, 295, 5000])
    expect(title(tl)).toBe('4 of 6 posts left')
    // Its height is that of the whole number: the page does not move.
    expect(tl.shadowRoot!.querySelector('caribou-feed-size')!.shadowRoot!.querySelector('h2')!.dataset.room).toBe('6 posts since your last visit')
    // Back up: read stays read.
    await scrolled(tl, [10, 110, 210, 310, 410, 510, 5000])
    expect(title(tl)).toBe('4 of 6 posts left')
    const again = await reload(seven)
    expect(title(again)).toBe('4 of 6 posts left')
    expect(rows(again)).toEqual(['9', '8', '7', '6', '5', '4', 'end'])
    await scrolled(again, [-605, -505, -405, -305, -205, 95, 195], 'wheel')
    expect(title(again)).toBe('You have read all 6 posts')
    document.body.replaceChildren()
    vi.setSystemTime(NOW + HOME_VISIT_MS)
    expect(sizeOf(await reload(seven))).toBeNull()
  })

  it('a scroll that the reader did not make reads nothing', async () => {
    readTo(3)
    const tl = await mount(page(seven))
    await scrolled(tl, [10, 110, 210, 310, 410, 510, 5000])
    await scrolled(tl, [-305, -205, -105, -5, 95, 195, 5000])
    await new Promise((r) => setTimeout(r, 250))
    expect(title(tl)).toBe('6 posts since your last visit')
    // From there on, only what the reader goes past.
    await scrolled(tl, [-405, -305, -205, -105, -5, 95, 5000], 'wheel')
    expect(title(tl)).toBe('5 of 6 posts left')
  })

  it('a wheel or touch that is told after its scroll still counts', async () => {
    readTo(3)
    const tl = await mount(page(seven))
    await scrolled(tl, [10, 110, 210, 310, 410, 510, 5000])
    const down = [-205, -105, -5, 95, 195, 295, 5000]
    await scrolled(tl, down)
    await scrolled(tl, down, 'wheel')
    expect(title(tl)).toBe('4 of 6 posts left')
  })

  it('the end on the screen from the start does not say that all is read', async () => {
    readTo(3)
    const tl = await mount(page([mk(5), mk(4), mk(3)]))
    await scrolled(tl, [10, 110, 210])
    expect(title(tl)).toBe('2 posts since your last visit')
    await scrolled(tl, [10, 110, 210], 'wheel')
    expect(title(tl)).toBe('You have read all 2 posts')
    FakeIo.see('[data-end]')
    await apply(tl, mk(7), mk(6))
    await scrolled(tl, [10, 110, 210])
    expect(title(tl)).toBe('2 posts since your last visit')
  })

  it('new posts that come in above the window are not read, and a reload knows both parts', async () => {
    readTo(3)
    const tl = await mount(page(seven))
    await scrolled(tl, [10, 110, 210, 310, 410, 510, 5000], 'wheel')
    await scrolled(tl, [-205, -105, -5, 95, 195, 295, 5000])
    await apply(tl, mk(12), mk(11), mk(10))
    expect(title(tl)).toBe('7 of 9 posts left')
    await scrolled(tl, [-505, -405, -305, -205, -105, -5, 95, 195, 295, 5000])
    expect(title(tl)).toBe('7 of 9 posts left')
    await scrolled(tl, [10, 110, 210, 310, 410, 510, 610, 710, 810, 5000], 'wheel')
    await scrolled(tl, [-105, -5, 95, 195, 295, 395, 495, 595, 695, 5000])
    expect(title(tl)).toBe('6 of 9 posts left')
    expect(title(await reload([mk(12), mk(11), mk(10), ...seven]))).toBe('6 of 9 posts left')
  })

  it('a post that a filter hides, in the middle, does not make others read', async () => {
    readTo(3)
    updatePrefs(alice, { homeOldest: true })
    const tl = await mount(page([mk(6), mk(5), mk(4), mk(3)]))
    await scrolled(tl, [200, NaN, 300, 5000], 'wheel')
    await scrolled(tl, [100, NaN, 200, 5000])
    expect(title(tl)).toBe('3 posts since you last caught up')
    expect(homePlace(alice)?.id).toBe('3')
    await scrolled(tl, [-105, NaN, -5, 5000])
    expect(title(tl)).toBe('2 of 3 posts left')
    expect(homePlace(alice)?.id).toBe('4')
  })

  it('a jump on the trail reads nothing in between, a key alone neither', async () => {
    readTo(3)
    const tl = await mount(page(seven))
    await scrolled(tl, [10, 110, 210, 310, 410, 510, 5000])
    ;(tl as unknown as { onTrailJump(e: unknown): void }).onTrailJump({ detail: '6' })
    await scrolled(tl, [-305, -205, -105, -5, 95, 195, 5000])
    expect(title(tl)).toBe('6 posts since your last visit')
    await scrolled(tl, [-405, -305, -205, -105, -5, 95, 5000], 'wheel')
    expect(title(tl)).toBe('5 of 6 posts left')
  })

  it('after a jump on the trail, a drag of the scroll bar counts again', async () => {
    readTo(3)
    const tl = await mount(page(seven))
    ;(tl as unknown as { onTrailJump(e: unknown): void }).onTrailJump({ detail: '6' })
    await scrolled(tl, [-305, -205, -105, -5, 95, 195, 5000])
    dispatchEvent(new Event('pointerdown'))
    await scrolled(tl, [-405, -305, -205, -105, -5, 95, 5000])
    expect(title(tl)).toBe('5 of 6 posts left')
  })

  it('a key that moves nothing does not say that all is read', async () => {
    readTo(3)
    const tl = await mount(page([mk(5), mk(4), mk(3)]))
    await scrolled(tl, [10, 110, 210], 'keydown')
    expect(title(tl)).toBe('2 posts since your last visit')
    await scrolled(tl, [0, 100, 200])
    expect(title(tl)).toBe('You have read all 2 posts')
  })

  it('oldest first after a long time: what was read is kept for the other order and a reload', async () => {
    readTo(3)
    updatePrefs(alice, { homeOldest: true })
    const tl = await mount(page(seven))
    await scrolled(tl, [10, 110, 210, 310, 410, 510, 5000], 'wheel')
    await scrolled(tl, [-105, -5, 95, 195, 295, 395, 5000])
    button(tl, 'caribou-feed-size', 'oldest-first')!.click()
    await settle(tl)
    const again = await reload(seven)
    expect(rows(again)).toEqual(['9', '8', '7', '6', '5', '4', 'end'])
    expect(title(again)).toBe('5 of 6 posts left')
  })

  it('a post with no row is not read because the ones around it are', async () => {
    readTo(3)
    const hidden = { ...mk(5), filtered: [{ filter: { title: 'x', context: ['home'], filterAction: 'hide' }, keywordMatches: [], statusMatches: [] }] }
    const tl = await mount(page([mk(6), hidden as never, mk(4), mk(3)]))
    await scrolled(tl, [-305, -205, -105, 50], 'wheel')
    expect(title(tl)).toBe('You have read all 2 posts')
    statusCache.value = new Map()
    expect(title(await reload([mk(6), mk(5), mk(4), mk(3)]))).toBe('1 of 3 posts left')
  })

  it('oldest first counts down too, and the other order knows it', async () => {
    readTo(3)
    updatePrefs(alice, { homeOldest: true })
    const tl = await mount(page(seven))
    await scrolled(tl, [10, 110, 210, 310, 410, 510, 5000], 'wheel')
    await scrolled(tl, [-105, -5, 95, 195, 295, 395, 5000])
    expect(title(tl)).toBe('5 of 6 posts left')
    button(tl, 'caribou-feed-size', 'oldest-first')!.click()
    await settle(tl)
    expect(rows(tl)[0]).toBe('9')
    expect(title(tl)).toBe('5 of 6 posts left')
  })

  it('other timelines have no end', async () => {
    readTo(3)
    const tl = await mount(page([mk(5), mk(4), mk(3), mk(2)]), 'local')
    expect(rows(tl)).toEqual(['5', '4', '3', '2'])
    expect(sizeOf(tl)).toBeNull()
  })
})

describe('the size line', () => {
  const size = { kind: 'exact' as const, posts: 29, people: 14, minutes: 4, since: 'visit' as const, stopped: null, left: null }
  it('has words for each case', () => {
    expect(sizeText(size)).toEqual(['29 posts since your last visit', 'From 14 people, about 4 minutes.'])
    expect(sizeText({ ...size, posts: 1, people: 1, minutes: 1 })).toEqual(['1 post since your last visit', 'From 1 person, about 1 minute.'])
    expect(sizeText({ ...size, kind: 'more', posts: 60 })).toEqual(['At least 60 posts since your last visit', ''])
    expect(sizeText({ ...size, kind: 'more', posts: 395, stopped: 'far' })).toEqual(['At least 395 posts since your last visit', 'That is a lot to read.'])
    expect(sizeText({ ...size, since: 'end' })[0]).toBe('29 posts since you last caught up')
  })
  it('says what is left once some is read', () => {
    const left = { posts: 8, people: 5, minutes: 1 }
    expect(leftText(size)).toEqual(sizeText(size))
    expect(leftText({ ...size, left })).toEqual(['8 of 29 posts left', 'From 5 people, about 1 minute.'])
    expect(leftText({ ...size, left, kind: 'more', posts: 400, stopped: 'far' })).toEqual(['8 of at least 400 posts left', 'That is a lot to read.'])
    expect(leftText({ ...size, left, kind: 'cut', posts: 399 }, true)[1]).toContain('starts 399 posts back')
    expect(leftText({ ...size, left: { ...left, posts: 0 } })).toEqual(['You have read all 29 posts', ''])
    expect(leftText({ ...size, posts: 1, left: { ...left, posts: 0 } })[0]).toBe('You have read the new post')
  })
  it('reads text, not markup, and a script with no spaces', () => {
    const s = (content: string) => readingSeconds({ content, mediaAttachments: [] } as never)
    expect(s('<p><a href="https://example.test/a b c">one</a></p>')).toBeCloseTo(3 + 60 / 220)
    expect(s(`<p>${'空'.repeat(440)}</p>`)).toBeCloseTo(63)
  })
})
