import { LitElement, html, css, nothing, type PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { repeat } from 'lit/directives/repeat.js'
import { batch, effect, untracked } from '@preact/signals-core'
import type { Status } from '@beatzball/caribou-mastodon-client'
import {
  activeClient, activeUserKey, createKeepAlive, createTimelineStore, homeEndsOf, normalizeTagName, readPrefs,
  startPolling, type TimelineStore,
} from '@beatzball/caribou-state'
import {
  createIntersectionObserver, type CaribouIntersectionObserver,
} from '@beatzball/caribou-ui-headless'
import './caribou-status-card.js'
import './caribou-new-posts-banner.js'
import './caribou-button.js'
import './caribou-feed-size.js'
import './caribou-feed-end.js'
import { counts, HomeVisit, OLDEST_STEP, type FeedSize } from './_home-visit.js'
import { quietGaps, quietText } from './_quiet-gaps.js'
import { STALE_MS, isCachedSnapshot, trackUpdate } from './_page-cache.js'
import { timelineFilterContext } from './_status-filter.js'
import { findShell, isElsewhere, loadReaderViewFrom } from './_shell.js'
import { settleSplash } from './_splash.js'
import { picture, pictureBox } from './_picture.js'
import { loadQuietly } from './_stale-build.js'
import { spaClick } from './_spa-link.js'
import { oneSlicePerThread } from './_bluesky-slices.js'
import { CARD_AVATAR, CARD_PAD, THREAD_LINE_REACH, THREAD_LINE_X } from './_card-geometry.js'

export type TimelineKind = 'home' | 'local' | 'public' | 'bookmarks' | 'hashtag' | 'list' | 'feed'

export interface TimelineInitial {
  statuses: Status[]
  /** Where the next page starts, as the server's page named it: opaque. */
  nextCursor: string | null
}

function sameItems<T>(a: readonly T[], b: readonly T[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

// The stores of the timelines the reader saw last, so coming back to one
// shows its posts at once instead of fetching them again. The keep-alive
// empties itself when the active account changes.
const stores = createKeepAlive<TimelineStore>(12)
// The visit to Home that goes with its kept store (README, "Home ends").
const visits = new WeakMap<TimelineStore, HomeVisit>()

// On a full page load the router can mount the page twice (README); the second
// mount must not refetch what the first one has just loaded. The outlet is
// marked settled only once the page that stays is live.
const firstLoadSettling = () => !document.querySelector('litro-outlet[data-litro-settled]')

// Only the first page of a timeline is kept. `?max_id=` is an older page,
// reached by the no-JS "Older posts" link; kept under the timeline's name it
// would become the list the next visit shows.
const isFirstPage = () => !new URLSearchParams(location.search).has('max_id')

// The timelines that are kept. Bookmarks are not, yet: their pages run by a
// bookmark cursor, and a `since_id` check by status id does not fit them.
const KEPT: ReadonlySet<TimelineKind> = new Set(['home', 'local', 'public', 'hashtag', 'list', 'feed'])

// The timelines that say how long there were no posts: people's posts, in time order. A
// hashtag is quiet most of the time, and a Bluesky feed has an order of its own.
const QUIET: ReadonlySet<TimelineKind> = new Set(['home', 'local', 'public', 'list'])

// What tells that the reader may have moved on the page, and how long after a
// scroll it can come.
const OWN_SCROLL_MS = 200
const MOVES = ['scroll', 'wheel', 'touchmove', 'keydown', 'pointerdown'] as const

// A row with a post on the page. A filter hides one with "display: none".
const isRow = (li: Element) => !li.matches('[data-end], [data-quiet]') && li.getBoundingClientRect().height > 0

/** The post of a row. In a slice, its own post is the last card. */
const rowId = (li: Element) => Array.from(li.querySelectorAll<HTMLElement>('caribou-status-card')).pop()?.dataset.statusId ?? ''

type Row = Status | 'end' | { quiet: number; above: string }

@customElement('caribou-timeline')
export class CaribouTimeline extends LitElement {
  static override styles = [pictureBox, css`
    :host { display: block; position: relative; }
    ul { list-style: none; margin: 0; padding: 0; }
    ul:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    /* A card hidden by a filter, a mute or a block takes its row with it. */
    li:has(> caribou-status-card[hidden]),
    li:has(> [data-slice] > caribou-status-card[hidden]) { display: none; }
    [data-quiet] {
      padding: var(--space-4); text-align: center;
      color: var(--fg-1); background: var(--bg-1); border-block-end: 1px solid var(--border);
    }
    /* A Bluesky Home slice (README, "Bluesky views"): the posts above the
       reply, joined to it by the line their cards draw. */
    /* The skipped posts: the thread line runs on through, dotted. */
    .gap {
      position: relative; display: flex; align-items: center; min-block-size: 2rem;
      padding-inline-start: calc(${CARD_PAD} + ${CARD_AVATAR} + var(--space-3));
      color: var(--fg-muted);
    }
    .gap::before {
      content: ''; position: absolute; inset-inline-start: ${THREAD_LINE_X};
      inset-block: 0 ${THREAD_LINE_REACH};
      border-inline-start: 2px dotted var(--border);
    }
    .visually-hidden {
      position: absolute; width: 1px; height: 1px; overflow: hidden;
      clip-path: inset(50%); white-space: nowrap;
    }
    .notice { padding: var(--space-4); color: var(--fg-muted); }
    [role="alert"] { padding: var(--space-4); color: var(--danger); }
    .failed { display: flex; align-items: center; gap: var(--space-2); padding-inline-end: var(--space-4); }
    .failed [role="alert"] { flex: 1; }
    a[data-sentinel] {
      display: block; padding: var(--space-4);
      color: var(--fg-muted); text-align: center;
    }
    h2 { margin: 0 0 var(--space-1); font-size: 1.25rem; line-height: 1.75rem; font-weight: 600; color: var(--fg-0); }
    .notice p { margin: 0; }
    .find { display: inline-flex; align-items: center; min-block-size: 44px; color: var(--accent); }
    .find:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  `]

  @property({ reflect: true }) kind: TimelineKind = 'home'
  // The hashtag, for `kind="hashtag"`. Set once: the router makes a new
  // page, and so a new timeline, for every tag.
  @property({ reflect: true }) tag = ''
  // The list's id, for `kind="list"`. Set once, like `tag`.
  @property({ reflect: true }) list = ''
  // `bsky` on the Bluesky hashtag page (`/tags/<tag>?net=bsky`). That page
  // is another list from the Mastodon one: it keeps its own store, and the
  // older-posts link keeps the query. Set once, like `tag`.
  @property({ reflect: true }) net = ''
  // The Bluesky feed's AT URI, for `kind="feed"` (#194). Set once, like `tag`.
  @property({ reflect: true }) feed = ''
  // The first page, fetched by the page's `pageData` on the server. The
  // server renders straight from it; the client seeds its store with it, so
  // the first client render equals the server render and no fetch runs.
  @property({ attribute: false }) initial: TimelineInitial | null = null

  @state() private statuses: Status[] = []
  @state() private loading = false
  @state() private errorMsg: string | null = null
  // A failed older page shows at the bottom, where the reader is looking.
  @state() private failedOlder = false
  @state() private hasMore = true
  // The store's cursor for the next page, which the no-JS link carries.
  @state() private nextCursor: string | null = null
  // Posts that were read ahead wait in the store, also after the last page.
  @state() private buffered = false
  @state() private newPostsCount = 0
  // The new posts are a gap: "Many new posts", and applying replaces.
  @state() private newPostsGap = false
  // False while nobody is signed in on this device (browsing /local or
  // /public with the instance cookie only). The store then has no client
  // and cannot fetch a page in place.
  @state() private canFetch = false
  // Set while a Retry runs. The store clears its error as the retry starts;
  // the failed block stays in place with a busy button until it is done, so
  // the button the reader pressed keeps focus (#108). `older` says where the
  // block was, since the store no longer does.
  @state() private retrying: { older: boolean } | null = null

  // Home only: the index of the first post under the end (-1: no end in the
  // list), the line on top, and what the reader opened.
  @state() private endAt = -1
  @state() private size: FeedSize | null = null
  @state() private offerToday = false
  @state() private olderOpen = false
  // The posts of the trail beside Home, once its code is here.
  @state() private trail: readonly Status[] = []
  @state() private trailReady = false

  // "Oldest first" on Home: chosen, in that order now, waiting for the end,
  // and how many rows show.
  @state() private oldest = false
  @state() private upward = false
  @state() private looking = false
  @state() private upRows = 0

  private store: TimelineStore | null = null
  private visit: HomeVisit | null = null
  private endIo: CaribouIntersectionObserver | null = null
  private observedEnd: unknown[] = []
  // The first page is from a server that is not the reader's (README, "Post
  // addresses"): the reader's client cannot page it.
  private elsewhere = false
  private disposeBindings: (() => void) | null = null
  private stopPolling: (() => void) | null = null
  private io: CaribouIntersectionObserver | null = null
  private observedSentinel: Element | null = null
  private loadingOlder = false

  override connectedCallback() {
    super.connectedCallback()
    // Re-attach after a move in the DOM. On the first connect there is no
    // store yet — `willUpdate` makes it.
    if (this.store && !this.disposeBindings) {
      this.bind(this.store)
      this.requestUpdate()
    }
  }

  override disconnectedCallback() {
    this.disposeBindings?.()
    this.disposeBindings = null
    this.stopPolling?.()
    this.stopPolling = null
    this.io?.disconnect()
    this.observedSentinel = null
    this.endIo?.disconnect()
    this.observedEnd = []
    this.moreIo?.disconnect()
    this.observedMore = []
    cancelAnimationFrame(this.markFrame)
    this.markFrame = 0
    this.watching = false
    this.startOver()
    for (const type of MOVES) removeEventListener(type, this.onMove)
    super.disconnectedCallback()
  }

  protected override willUpdate(changed: PropertyValues<this>) {
    // The store is made here and not in `connectedCallback`: while hydration
    // is deferred the element connects before its parent has set `initial`.
    // The server also runs `willUpdate`, and must not make a store — the
    // status cache behind it is a process-wide global. (`typeof window`, not
    // Lit's `isServer`, which is also true in the unit tests.)
    if (typeof window === 'undefined') return
    if (this.store) {
      // The page got fresh data in the background (`enterWithCache`).
      if (changed.has('initial') && this.initial && !isCachedSnapshot(this.initial)) {
        this.store.offer(this.initial.statuses, this.initial.nextCursor)
        this.loadReaderView(this.initial.statuses)
      }
      return
    }
    const instance = findShell(this)?.getAttribute('instance') ?? ''
    this.elsewhere = !!this.initial && !this.initial.statuses.some((s) => s.bluesky) && isElsewhere(instance)
    const keep = KEPT.has(this.kind) && isFirstPage()
    // One kept store per tag; `#AI` and `#ai` are one tag.
    const name = this.kind === 'hashtag' ? `hashtag:${this.net ? `${this.net}:` : ''}${normalizeTagName(this.tag)}`
      : this.kind === 'list' ? `list:${this.list}`
      : this.kind === 'feed' ? `feed:${this.feed}` : this.kind
    const keepKey = this.elsewhere ? `${instance.toLowerCase()}/${name}` : name
    const kept = keep ? stores.get(keepKey) : undefined
    if (kept) {
      this.store = kept
      this.visit = this.visitOf(kept)
      this.bind(kept)
      const old = Date.now() - kept.syncedAt.peek() > STALE_MS
      // The list is already there; what is new goes to the banner. A cached
      // snapshot is what the store was filled from, so it adds nothing.
      if (this.initial && !isCachedSnapshot(this.initial)) {
        kept.offer(this.initial.statuses, this.initial.nextCursor)
        this.loadReaderView(this.initial.statuses)
      }
      if (activeClient.peek() && !this.elsewhere && !firstLoadSettling()) {
        const refresh = kept.refresh()
        if (old) trackUpdate(refresh)
      }
      return
    }
    const storeKind = this.kind === 'hashtag' ? { type: 'hashtag' as const, tag: this.tag }
      : this.kind === 'list' ? { type: 'list' as const, id: this.list }
      : this.kind === 'feed' ? { type: 'feed' as const, uri: this.feed } : this.kind
    this.store = createTimelineStore(storeKind, {
      clientSource: () => activeClient.value,
      ...(this.initial ? { initial: this.initial } : {}),
      elsewhere: this.elsewhere,
    })
    if (keep) stores.set(keepKey, this.store)
    if (keep) this.visit = this.visitOf(this.store)
    this.bind(this.store)
    // The server already paid for the first page when `initial` is set.
    if (!this.initial) void this.store.load()
    else this.loadReaderView(this.initial.statuses)
  }

  // The visit that goes with a kept Home store. None when the reader turned
  // it off in Settings: Home then has no size line and no end.
  private visitOf(store: TimelineStore): HomeVisit | null {
    const reader = activeUserKey.peek()
    if (this.kind !== 'home' || this.elsewhere || !reader || !homeEndsOf(readPrefs(reader))) return null
    const kept = visits.get(store)
    if (kept) return kept
    const visit = new HomeVisit(reader, store, () => activeClient.peek()?.timelineOrder('home') ?? null)
    visits.set(store, visit)
    return visit
  }

  // The server fetched `initial` without the reader's token, so it has none
  // of the reader's filters; ask again for the reader's copy.
  private loadReaderView(statuses: readonly Status[]) {
    loadReaderViewFrom(findShell(this)?.getAttribute('instance') ?? '', statuses)
  }

  private bind(store: TimelineStore) {
    this.disposeBindings = effect(() => {
      // `statuses` in the store depends on the global status cache, which
      // gets a new Map on every write — including poll ticks that only add
      // statuses this timeline does not show yet. So the array is a new
      // reference on every poll. Keep the old array unless an element
      // really changed, so a quiet poll does not even re-render the list.
      const visit = this.visit
      void store.statuses.value
      if (visit) untracked(() => visit.begin())
      const statuses = store.statuses.value
      if (!sameItems(statuses, this.statuses)) this.statuses = statuses
      this.loading = store.loading.value
      this.errorMsg = store.error.value?.message ?? null
      this.failedOlder = store.failedOp.value === 'loadMore'
      this.hasMore = store.hasMore.value
      this.nextCursor = store.nextCursor.value
      this.buffered = store.ahead.value.length > 0
      this.newPostsCount = store.newPostsCount.value
      this.newPostsGap = store.gap.value
      if (visit) {
        this.endAt = visit.end.value
        const size = visit.size.value
        if (JSON.stringify(size) !== JSON.stringify(this.size)) this.size = size
        this.offerToday = visit.offerToday.value
        this.olderOpen = visit.older.value
        this.oldest = visit.oldest.value
        this.upward = visit.upward.value
        this.looking = visit.looking.value
        this.upRows = visit.rows.value
        if (!sameItems(visit.trail.value, this.trail)) this.trail = visit.trail.value
      }
      this.canFetch = !this.elsewhere && activeClient.value !== null
    })
    if (this.kind === 'home') {
      this.stopPolling = startPolling({
        intervalMs: 30_000,
        fn: () => store.poll(),
      })
    }
  }

  protected override updated() {
    this.watchEnd()
    this.watchRows()
    this.loadTrail()
    // The timeline has something to show: posts, an error, or the empty
    // notice. The loading screen of a forward from `/` to it goes (issue 142).
    // A feed is a tab of Home.
    if (this.store && !(this.loading && this.statuses.length === 0)) settleSplash(this.kind === 'feed' ? '/home' : `/${this.kind}`)
    // The "Older posts" anchor is the no-JS pagination link. With JS and a
    // signed-in client it is also the infinite-scroll sentinel: when it
    // scrolls into view the next page loads in place. Without a client it
    // stays a plain link to the next server-rendered page — hijacking it
    // would fetch nothing, read that as the end of the timeline, and remove
    // the only way to older posts.
    //
    // After a failed page it waits: a fresh report for an anchor still in
    // view would fail again at once, and again. Retry starts it again. (A
    // failed page shows in place of the anchor, so there is none to find.)
    // A failed background check at the top does not stop paging: the
    // anchor stays a working way to older posts.
    const sentinel = this.canFetch ? this.renderRoot.querySelector('a[data-sentinel]') : null
    if (sentinel === this.observedSentinel) return
    this.observedSentinel = sentinel
    this.io?.disconnect()
    if (!sentinel) return
    this.io ??= createIntersectionObserver(this.onSentinelIntersect)
    this.io.observe(sentinel)
  }

  // The end on the screen means that the reader has read down to it. After an
  // Apply it can still be on the screen: a new observer reports it again.
  // The trail is an extra (README, "The trail"): its code comes after a paint
  // that shows the posts, and never on a phone, which has no room for it.
  private loadTrail() {
    if (this.trailAsked || this.trail.length < 2 || !matchMedia('(min-width: 768px)').matches) return
    this.trailAsked = true
    requestAnimationFrame(() => setTimeout(() => void loadQuietly(async () => {
      await import('./caribou-trail.js')
      this.trailReady = true
    })))
  }
  private trailAsked = false

  // Puts a post that is not on the page yet into the list, with the ones
  // before it, and some after it: the page must be able to scroll to it.
  private reach = async (id: string) => {
    const store = this.store
    if (this.goesUp && this.visit) {
      const rows = this.trail.length - this.trail.findIndex((s) => s.id === id) + OLDEST_STEP
      if (rows > this.visit.rows.peek()) this.visit.rows.value = rows
    } else if (store) {
      const waits = () => store.ahead.peek().some((s) => s.id === id)
      for (let more = waits(); more;) {
        more = waits()
        const before = store.statuses.peek().length
        await store.loadMore()
        if (store.statuses.peek().length === before) break
      }
    }
    await this.updateComplete
  }

  // Oldest first, and there is something to show in that order.
  private get goesUp() { return this.upward && this.trail.length > 0 }

  // `trail`, oldest first. One array for one list, so the trail beside Home
  // sees a new one only when the posts are new.
  private upList(): readonly Status[] {
    if (this.upFrom !== this.trail) {
      this.upFrom = this.trail
      this.upPosts = [...this.trail].reverse()
    }
    return this.upPosts
  }
  private upFrom: readonly Status[] | null = null
  private upPosts: readonly Status[] = []

  // Watches what the reader goes past, and oldest first shows more rows
  // before they get to the last one.
  private watchRows() {
    const up = this.goesUp
    const watch = this.visit !== null && this.isConnected
    if (watch !== this.watching) {
      this.watching = watch
      for (const type of MOVES) {
        if (watch) addEventListener(type, this.onMove, { passive: true })
        else removeEventListener(type, this.onMove)
      }
    }
    const more = up ? this.renderRoot.querySelector('[data-more]') : null
    const seen = [more, more && this.upRows]
    if (!sameItems(seen, this.observedMore)) {
      this.observedMore = seen
      this.moreIo?.disconnect()
      if (more) {
        this.moreIo ??= new IntersectionObserver((entries) => {
          if (this.visit && entries.some((e) => e.isIntersecting)) this.visit.rows.value += OLDEST_STEP
        }, { rootMargin: '0px 0px 800px 0px' })
        this.moreIo.observe(more)
      }
    }
    if (watch) this.markSoon()
    if (!up) return
    // Older rows can come from what was read ahead (a first visit's mark has
    // them open from the start).
    if (this.olderOpen && this.upRows >= this.trail.length) void this.pullOlder()
  }
  private watching = false
  private moreIo: IntersectionObserver | null = null
  private observedMore: readonly unknown[] = []

  // After a jump on the trail only the reader's own next move can say that
  // the end is reached. The trail's keys and drags are jumps.
  private jumped = false
  // Nothing in a list counts as read before the reader's own first move: the browser and
  // the router also scroll, to put a page back where it was.
  private moved = false
  // The same, and the page went with it: a key or a press alone reads nothing.
  private went = false
  private onMove = (e: Event) => {
    if (e.type !== 'scroll') {
      if (e.composedPath().some((n) => (n as Element).localName === 'caribou-trail')) return
      this.moved = true
      // A press alone moves nothing, but it can start a drag of the scroll
      // bar: the jump is over. Oldest first the place waits for a real move.
      if (e.type === 'pointerdown') {
        this.jumped &&= this.goesUp
        return
      }
      this.jumped = false
    }
    this.went ||= this.moved && e.type !== 'keydown'
    this.markSoon()
  }
  private markSoon() { this.markFrame ||= requestAnimationFrame(() => { this.markFrame = 0; this.mark() }) }
  private markFrame = 0

  // A post is read when its row went out at the top of the window. The last
  // rows cannot go that far: the end on the screen says it.
  private mark() {
    const { visit } = this
    const list = this.renderRoot.querySelector('ul')
    // The router hides a page before it takes it away.
    if (!visit || !this.isConnected || !list?.firstElementChild || list.getBoundingClientRect().height === 0) return
    const end = list.querySelector('[data-end]')
    const endBox = end?.getBoundingClientRect()
    const atEnd = !this.jumped && !!endBox && endBox.height > 0 && endBox.top < innerHeight
    // From the last place on, row by row: it costs what was scrolled, not the
    // whole list. Posts that came in above that place were not on the screen.
    const from = this.at?.isConnected ? this.at : null
    const gone = (li: Element) => li.getBoundingClientRect().bottom <= 0
    const passed: string[] = []
    let at: Element = from ?? list.firstElementChild
    while (at !== end && (!isRow(at) || gone(at))) {
      if (isRow(at)) passed.push(rowId(at))
      // Past the last row, and no end yet: stay on it.
      if (!at.nextElementSibling) break
      at = at.nextElementSibling
    }
    // Up again: nothing gets unread.
    let above = at.previousElementSibling
    for (; above && (!isRow(above) || !gone(above)); above = above.previousElementSibling) if (isRow(above)) at = above
    // First: it can start a new visit, which forgets what was read before.
    if (this.goesUp && atEnd) visit.passed(visit.posts[0]!.id)
    else if (this.goesUp && above) visit.passed(rowId(above))
    // A jump on the trail reads nothing in between. Oldest first it does: the
    // place went on, and the next load starts there.
    if (this.moved && from && (!this.jumped || this.goesUp)) visit.see(passed.filter(Boolean))
    if (this.went && atEnd) visit.seeAll()
    clearTimeout(this.resting)
    // Safari can send a scroll before the wheel or touch that made it. So a
    // scroll that nobody made yet counts as the page's own only a moment later.
    if (this.moved || !from) this.at = at
    else this.resting = setTimeout(() => { this.at = at }, OWN_SCROLL_MS)
  }
  /** The first row that was not above the window. */
  private at: Element | null = null
  private resting: ReturnType<typeof setTimeout> | undefined

  // The trail went to a post: the ones before it count as read.
  private onTrailJump = (e: CustomEvent<string>) => {
    if (!this.visit) return
    this.jumped = true
    this.moved = true
    if (!this.goesUp) return
    const list = this.upList()
    const before = list[list.findIndex((s) => s.id === e.detail) - 1]
    if (before) this.visit.passed(before.id)
  }

  // Oldest first: puts what was read ahead into the list, and at least one
  // post from under the end when there is one.
  private async pullOlder() {
    const { store, visit } = this
    if (!store || !visit || this.pulling) return
    this.pulling = true
    try {
      while (store.hasMore.peek() && (store.ahead.peek().length > 0 || store.statuses.peek().length <= visit.endIndex)) {
        const before = store.statuses.peek().length
        await store.loadMore()
        if (store.statuses.peek().length === before) break
      }
    } finally {
      this.pulling = false
    }
  }
  private pulling = false

  private watchEnd() {
    const end = this.renderRoot.querySelector('[data-end]')
    // Oldest first has a rule of its own (`mark`).
    const watch = [end, this.visit?.place.peek(), this.statuses[0]?.id, this.goesUp]
    if (sameItems(watch, this.observedEnd)) return
    this.observedEnd = watch
    this.endIo?.disconnect()
    if (!end || this.goesUp) return
    this.endIo ??= createIntersectionObserver((e) => { if (e.isIntersecting) this.visit?.reached() })
    this.endIo.observe(end)
  }

  // The button that had focus is gone: focus goes to the posts it showed.
  // With no row there, it goes to the row before.
  private async focusItem(index: number) {
    await this.updateComplete
    const list = this.renderRoot.querySelector('ul')
    const target = (list?.children[index] ?? list?.children[index - 1] ?? list) as HTMLElement | null | undefined
    target?.setAttribute('tabindex', '-1')
    target?.focus()
  }

  private onShowOlder = async () => {
    if (!this.visit) return
    if (this.goesUp) await this.pullOlder()
    const end = this.renderRoot.querySelector('[data-end]')
    const at = end ? Array.from(end.parentElement!.children).indexOf(end) : 0
    this.visit.older.value = true
    await this.focusItem(at + 1)
  }

  private onOldestFirst = (e: CustomEvent<boolean>) => {
    this.startOver()
    this.visit?.choose(e.detail)
  }

  // Another list is about to show: it waits for the reader's next move.
  private startOver() {
    clearTimeout(this.resting)
    this.moved = false
    this.went = false
    this.at = null
  }

  private onStartFromToday = () => {
    this.startOver()
    this.visit?.startFromToday()
    void this.focusItem(0)
  }

  private onSentinelIntersect = async (entry: IntersectionObserverEntry) => {
    if (!entry.isIntersecting || this.loadingOlder) return
    this.loadingOlder = true
    try {
      await this.store?.loadMore()
      await this.updateComplete
    } finally {
      this.loadingOlder = false
    }
    // A short page can leave the anchor in view, and an observer reports a
    // target only when its state changes. Observe again to get a fresh
    // report and keep loading until the anchor leaves the viewport or the
    // timeline ends (the anchor is then no longer rendered).
    if (this.io && this.observedSentinel?.isConnected && this.store?.failedOp.peek() !== 'loadMore') {
      this.io.disconnect()
      this.io.observe(this.observedSentinel)
    }
  }

  private onSentinelClick = (e: Event) => {
    // In-place paging owns the anchor; otherwise let the browser follow it.
    if (this.canFetch) e.preventDefault()
  }

  private onApplyNewPosts = async () => {
    const banner = this.renderRoot.querySelector('caribou-new-posts-banner')
    const hadFocus = !!banner && this.shadowRoot?.activeElement === banner
    // Oldest first they follow the last post, where the end was.
    const had = this.goesUp && !this.newPostsGap ? new Set(this.trail.map((s) => s.id)) : null
    this.startOver()
    batch(() => {
      if (had) this.visit?.join()
      this.store?.applyNewPosts()
      if (!had) this.visit?.applied()
    })
    await this.updateComplete
    // Only recover the banner's focus. A programmatic apply must leave
    // the reader's work position alone, including on a gap replacement.
    if (!hadFocus || !this.isConnected) return
    let active = document.activeElement
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
    if (active && active !== document.body && active !== banner && active.isConnected) return
    const list = this.renderRoot.querySelector('ul')
    const first = had && this.upList().find((s) => !had.has(s.id))
    const row = first && Array.from(list?.children ?? []).find((li) =>
      Array.from(li.querySelectorAll<HTMLElement>('caribou-status-card')).pop()?.dataset.statusId === first.id)
    const target = (row ?? list) as HTMLElement | null
    target?.setAttribute('tabindex', '-1')
    // No new row (a filter hides them all): the page stays where it is.
    target?.focus({ preventScroll: had !== null && !row })
  }

  private onRetry = async (e: Event) => {
    const store = this.store
    if (!store || this.retrying || this.errorMsg === null) return
    const button = e.currentTarget as HTMLElement
    const hadFocus = this.shadowRoot?.activeElement === button
    const older = this.failedOlder
    const before = this.shown(this.statuses).length
    this.retrying = { older }
    try {
      await store.retry()
    } finally {
      this.retrying = null
    }
    await this.updateComplete
    // Failed again: the same button is still there, and still focused.
    if (!hadFocus || button.isConnected) return
    // It worked and the button is gone. Focus must not fall to the page.
    // A check at the top that found posts: the button that shows them.
    if (!older && this.newPostsCount > 0) {
      const banner = this.renderRoot.querySelector<LitElement>('caribou-new-posts-banner')
      await banner?.updateComplete
      const show = banner?.shadowRoot?.querySelector<HTMLElement>('[data-action="apply-new-posts"]')
      if (show) {
        show.focus()
        return
      }
    }
    // Else, after an older page, the first post that came in (or the last
    // one, when the page was empty); else the top of the list.
    const list = this.renderRoot.querySelector('ul')
    const items = Array.from(list?.children ?? []).filter((li) => !li.matches('[data-end], [data-quiet]'))
    const target = (older ? items[before] ?? items[before - 1] : null)
      ?? list ?? this.renderRoot.querySelector<HTMLElement>('.notice')
    if (!(target instanceof HTMLElement)) return
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
    target.focus()
  }

  override render() {
    // No store: this is the server. It renders from `initial` alone.
    const statuses = this.store ? this.statuses : (this.initial?.statuses ?? [])
    // The cursor is opaque: the link carries it as the page named it, never
    // the last post's id.
    const nextCursor = this.store ? this.nextCursor : (this.initial?.nextCursor ?? null)
    const hasMore = this.buffered || (nextCursor != null && (this.store ? this.hasMore : true))
    const query = [this.net && `net=${encodeURIComponent(this.net)}`, nextCursor != null && `max_id=${encodeURIComponent(nextCursor)}`]
    // A failed background check must not hide the list the reader has; it
    // shows above it until a later check works.
    const failed = this.errorMsg !== null || this.retrying !== null
    const failedOlder = this.retrying ? this.retrying.older : this.failedOlder
    if (failed && statuses.length === 0) return this.renderFailed()
    if (this.loading && statuses.length === 0) {
      return html`<div class="notice">${this.kind === 'bookmarks' ? 'Loading your bookmarks…' : 'Loading your timeline…'}</div>`
    }
    const shown = this.shown(statuses)
    const last = shown[shown.length - 1]
    const context = timelineFilterContext(this.kind) ?? ''
    // A list ends only on a null cursor: an empty page can have more behind
    // it (README, "Bluesky views"). The empty notice waits for the real end;
    // until then the anchor below stays, and loads on.
    if (!last && !hasMore) {
      if (this.kind === 'home') {
        return html`<div class="notice">${picture('home')}
          <h2>Home is empty</h2>
          <p>Follow people, and their posts show here, newest first.</p>
          <a class="find" href="/search" @click=${spaClick}>Find people</a>
        </div>`
      }
      const empty = this.kind === 'bookmarks' ? 'No bookmarks yet.'
        : this.kind === 'hashtag' ? `No posts with #${this.tag} yet.`
        : this.kind === 'list' ? 'No posts in this list yet.'
        : this.kind === 'feed' ? 'No posts in this feed yet.' : 'No posts yet.'
      return html`<div class="notice">${empty}</div>`
    }
    // Home ends at the last visit (README, "Home ends"); `closed` keeps what is under
    // the end behind its button.
    const above = this.endAt === -1 ? shown : this.shownAbove(statuses, shown)
    const ends = this.visit?.place.peek() != null && (this.endAt !== -1 || !hasMore)
    const up = this.goesUp
    // Oldest first, only the first rows; the end comes after the last one.
    const part = up && this.upRows < this.trail.length
    const closed = this.looking || (up ? part || !this.olderOpen : this.endAt !== -1 && !this.olderOpen)
    const rows: readonly Row[] = up
      ? [...[...this.withQuiet(this.visit!.posts, this.trail.slice(Math.max(0, this.trail.length - this.upRows)))].reverse(),
          ...part ? [] : ['end' as const], ...closed || this.endAt === -1 ? [] : this.withQuiet(statuses, shown.slice(above.length))]
      : !ends ? this.withQuiet(statuses, shown)
      : [...this.withQuiet(statuses, above), 'end', ...closed ? [] : this.withQuiet(statuses, shown.slice(above.length))]
    const none = this.size?.kind === 'exact' && this.size.posts === 0
    // Keyed by status id, and each card gets the status object itself. A
    // poll or a prepend therefore leaves every surviving card alone: same
    // key, same `.status` reference, no card update, no avatar re-fetch.
    //
    // The anchor href is query-only so the server (which has no location)
    // and the client render the same string; the browser resolves it
    // against the current path.
    // New posts go on top, or oldest first after the last post: there the
    // banner waits until that one is on the page.
    const banner = html`<caribou-new-posts-banner
          .count=${part ? 0 : this.newPostsCount}
          ?many=${this.newPostsGap}
          @apply-new-posts=${this.onApplyNewPosts}
        ></caribou-new-posts-banner>`
    return html`
      <div>
        ${failed && !failedOlder ? this.renderFailed() : nothing}
        ${up ? nothing : banner}
        ${this.size && !none ? html`<caribou-feed-size .size=${this.size} ?offer=${this.offerToday} ?oldest=${this.oldest}
          @oldest-first=${this.onOldestFirst}
          @start-from-today=${this.onStartFromToday}></caribou-feed-size>` : nothing}
        ${this.trailReady && this.trail.length > 1 && !this.looking
          ? html`<caribou-trail .posts=${up ? this.upList() : this.trail} ?oldest=${up} @trail-jump=${this.onTrailJump} .reach=${this.reach}></caribou-trail>` : nothing}
        ${this.looking ? html`<div class="notice" role="status">Finding where you left off…</div>` : html`<ul>
          ${repeat(rows, (s) => s === 'end' ? s : 'quiet' in s ? `quiet:${s.above}` : s.id, (s) => s === 'end'
            ? html`<li data-end><caribou-feed-end ?none=${none} since=${this.size?.since ?? 'visit'}
              ?older=${closed && (hasMore || (up ? this.visit!.endIndex < this.visit!.posts.length : this.endAt < statuses.length))} @show-older=${this.onShowOlder}></caribou-feed-end></li>`
            : 'quiet' in s
            ? html`<li data-quiet>${quietText(s.quiet)}</li>`
            : this.contextOf(s)
            // A slice with context is one group, "Thread", inside its list
            // item (README, "Bluesky views").
            ? html`
            <li><div role="group" aria-label="Thread" data-slice>${this.renderContext(s, context)}<caribou-status-card data-status-id=${s.id} .status=${s}
              filter-context=${context}></caribou-status-card></div></li>
          `
            : html`
            <li><caribou-status-card data-status-id=${s.id} .status=${s}
              filter-context=${context}></caribou-status-card></li>
          `)}
        </ul>`}
        ${part ? html`<div data-more></div>` : nothing}
        ${up ? banner : nothing}
        ${closed ? nothing : failed && failedOlder
          ? this.renderFailed()
          : hasMore
          ? html`<a href="?${query.filter(Boolean).join('&')}" rel="next" data-sentinel
                    @click=${this.onSentinelClick}>Older posts →</a>`
          : nothing}
      </div>
    `
  }

  // Home only: one slice per thread (README, "Bluesky views"). Kept while
  // the list is the same array, so a quiet poll does not build a new one.
  private shownFrom: readonly Status[] | null = null
  private shownList: readonly Status[] = []
  private shown(statuses: readonly Status[]): readonly Status[] {
    if (this.kind !== 'home') return statuses
    if (statuses !== this.shownFrom) {
      this.shownFrom = statuses
      this.shownList = oneSlicePerThread(statuses)
    }
    return this.shownList
  }

  // Puts a line above each post that comes after quiet hours. The hours are
  // of the whole list: a post that has no row here was posted all the same.
  // The list has no hole: posts that are not joined to it (`gap`) wait in the
  // banner and then replace it.
  private withQuiet(statuses: readonly Status[], posts: readonly Status[]): readonly Row[] {
    if (!QUIET.has(this.kind)) return posts
    if (statuses !== this.quietFrom) {
      const context = timelineFilterContext(this.kind)
      const drawn = new Set(this.shown(statuses))
      this.quietFrom = statuses
      this.quietMap = quietGaps(statuses, (s) => drawn.has(s) && counts(s, context))
    }
    return posts.flatMap((s, i) => {
      const quiet = i > 0 && this.quietMap.get(s.id)
      return quiet ? [{ quiet, above: s.id }, s] : [s]
    })
  }
  private quietFrom: readonly Status[] | null = null
  private quietMap: ReadonlyMap<string, number> = new Map()

  // The shown posts above the end. A thread is above it when its newest post is.
  private shownAbove(statuses: readonly Status[], shown: readonly Status[]): readonly Status[] {
    const newer = new Set(statuses.slice(0, this.endAt).map((s) => s.id))
    return shown.filter((s) => newer.has(s.id))
  }

  // The root, a gap, and the parent of a Bluesky Home reply, oldest first.
  // Each is a full card of its own; `joined` draws the line down to the
  // next one.
  private contextOf(s: Status) {
    return this.kind === 'home' && !s.reblog ? s.bluesky?.replyContext : undefined
  }

  private renderContext(s: Status, context: string) {
    const ctx = this.contextOf(s)
    if (!ctx) return nothing
    const card = (post: Status) => html`<caribou-status-card joined data-status-id=${post.id} .status=${post}
      filter-context=${context}></caribou-status-card>`
    return html`<div class="context">${ctx.root ? card(ctx.root) : nothing}${ctx.gap
      ? html`<div class="gap"><span aria-hidden="true">…</span><span class="visually-hidden">Earlier replies not shown</span></div>`
      : nothing}${card(ctx.parent)}</div>`
  }

  private renderFailed() {
    // The alert is empty while a Retry runs. A retry that fails again then
    // puts the message back as new text, and a screen reader announces it
    // again; the same text left in place would be silent.
    return html`<div class="failed"><div role="alert">${this.retrying ? '' : this.errorMsg}</div>
      <caribou-button variant="secondary" data-action="retry" ?loading=${this.retrying !== null}
        @click=${this.onRetry}>Retry</caribou-button></div>`
  }
}
