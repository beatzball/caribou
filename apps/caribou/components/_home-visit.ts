import { batch, computed, signal } from '@preact/signals-core'
import type { UserKey } from '@beatzball/caribou-auth'
import type { Status, TimelineOrder } from '@beatzball/caribou-mastodon-client'
import {
  HOME_VISIT_MS, homeOldestOf, homePlace, homePlaceAtLoad, homeSeenAtLoad, moveHomePlace, noteFirstHomeVisit, noteHomeSeen, noteHomeVisit, placeAt,
  placeIndex, readPrefs, startHomeAt, startHomeFromToday, startHomeVisitAt,
  updatePrefs,
  type HomePlace, type HomeRange, type TimelineStore,
} from '@beatzball/caribou-state'
import { oneSlicePerThread } from './_bluesky-slices.js'
import { uiOf } from './_bluesky-moderation.js'
import { filterVerdict, type FilterContext } from './_status-filter.js'

/** The most posts Home reads to find where the reader stopped. */
export const HOME_LIMIT = 400

/** Oldest first, Home shows this many rows at a time. */
export const OLDEST_STEP = 40

export interface FeedSize {
  /**
   * `first`: a first visit. `more`: the end is not found (yet), so the numbers
   * are the least there is. `cut`: oldest first, and the end is too far back,
   * so the list starts at the oldest post that was read ahead.
   */
  kind: 'first' | 'more' | 'cut' | 'exact'
  posts: number
  people: number
  minutes: number
  /** What is not read yet. Null while nothing is read. */
  left: { posts: number; people: number; minutes: number } | null
  /** Where the posts start: the last visit, where the reader stopped (oldest first), the mark of a first visit, or midnight. */
  since: 'visit' | 'end' | 'first' | 'today'
  /** Why the end is not found: it is too far back, or older posts did not load. Null while it is looked for. */
  stopped: 'far' | 'failed' | null
}

// How long a post takes: 220 words a minute, a character of a script with no
// spaces is half a word, and some seconds to look at it and at each picture.
export function readingSeconds(s: Status): number {
  const post = s.reblog ?? s
  const text = (post.spoilerText || post.content || '').replace(/<[^>]*>/g, ' ')
  const dense = text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g)?.length ?? 0
  const words = text.match(/[^\s\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+/g)?.length ?? 0
  return (words + dense / 2) * (60 / 220) + 3 + (post.mediaAttachments?.length ?? 0) * 3
}

/** False for a post that a filter takes out of the list. */
export const counts = (s: Status, context: FilterContext | null = 'home') =>
  filterVerdict(s, context)?.action !== 'hide' && !uiOf(s.bluesky?.moderation, 'contentList')?.filter

/**
 * One visit to Home: where it ends, and how much is above that (README, "Home
 * ends"). Kept beside the timeline's store, so Back shows the same page.
 */
export class HomeVisit {
  /** Where this visit ends. Null on a first visit: it has no end. */
  readonly place = signal<HomePlace | null>(null)
  /** The reader opened the posts under the end. */
  readonly older = signal(false)
  /** "Start from today" shows. Set with the first posts, so nothing moves later. */
  readonly offerToday = signal(false)
  /** The reader wants the oldest new post first. */
  readonly oldest = signal(false)
  /** The list is in that order. Only when the end is known, and it never turns by itself while someone reads. */
  readonly upward = signal(false)
  /** The end is looked for, and the list waits for it. */
  readonly looking = signal(false)
  /** Oldest first: how many rows show. */
  readonly rows = signal(OLDEST_STEP)
  // Oldest first, after new posts joined: every post there was before, and
  // the ones of them that have a row.
  private readonly joined = signal<{ known: ReadonlySet<string>; rows: ReadonlySet<string> } | null>(null)
  /** Why the last look did not find the end. */
  private readonly stopped = signal<FeedSize['stopped']>(null)
  /** Oldest first, the end too far back: the real one. `place` is then the last post read ahead. */
  private readonly cutFrom = signal<HomePlace | null>(null)
  // The end was on the screen: all above it is read.
  private read = false
  // Newest first: the last top this tab has shown, and the place as it was
  // then. Another tab can have moved the stored place on since.
  private top: Status | null = null
  private left: HomePlace | null = null
  private since = Date.now()
  private looks = 0
  private started = false
  private readonly seconds = new Map<string, number>()

  constructor(
    private readonly userKey: UserKey,
    private readonly store: TimelineStore,
    private readonly order: () => TimelineOrder,
  ) {}

  // The posts in the list and the ones read ahead, and where the end is in them.
  private readonly all = computed(() => {
    const posts = [...this.store.statuses.value, ...this.store.ahead.value]
    const complete = !this.store.hasMore.value || (this.store.ahead.value.length > 0 && this.store.nextCursor.value === null)
    const place = this.place.value
    const at = place ? placeIndex(posts, place, this.order(), complete) : -1
    // The timeline is over and all of it is new: the end is under the last post.
    return { posts, complete, end: place && at === -1 && complete ? posts.length : at }
  })

  /** The list and the posts read ahead. */
  get posts(): readonly Status[] { return this.all.peek().posts }

  /** The index in `posts` of the first post under the end, or -1. */
  get endIndex(): number { return this.all.peek().end }

  /** The index in the list of the first post under the end (its length: right after the list), or -1. */
  readonly end = computed(() => this.all.value.end <= this.store.statuses.value.length ? this.all.value.end : -1)

  private readonly above = computed(() => {
    const { posts, end } = this.all.value
    const above = end === -1 ? posts : posts.slice(0, end)
    const joined = this.joined.value
    if (!joined) return oneSlicePerThread(above).filter((s) => counts(s))
    // A new reply does not take away the row that its thread already has.
    const fresh = oneSlicePerThread(above.filter((s) => !joined.known.has(s.id)))
    return [...fresh, ...above.filter((s) => joined.rows.has(s.id))].filter((s) => counts(s))
  })

  /** The posts of the trail: the ones above the end. Empty until the end is known, so it never grows. */
  readonly trail = computed<readonly Status[]>(() => this.place.value && this.all.value.end !== -1 ? this.above.value : [])

  readonly size = computed<FeedSize>(() => {
    const place = this.place.value
    const { end } = this.all.value
    const posts = this.above.value
    const read = this.readIds.value
    const left = posts.filter((s) => !read.has(s.id))
    return {
      kind: !place ? 'first' : end === -1 ? 'more' : this.cutFrom.value ? 'cut' : 'exact',
      ...this.amount(posts),
      left: left.length < posts.length ? this.amount(left) : null,
      since: place?.first ? 'first' : startsToday(place) ? 'today' : this.oldest.value ? 'end' : 'visit',
      stopped: this.stopped.value,
    }
  })

  private amount(posts: readonly Status[]) {
    let seconds = 0
    for (const s of posts) {
      if (!this.seconds.has(s.id)) this.seconds.set(s.id, readingSeconds(s))
      seconds += this.seconds.get(s.id)!
    }
    return { posts: posts.length, people: new Set(posts.map((s) => s.account.id)).size, minutes: Math.round(seconds / 60) }
  }

  // Read on this page, and before a reload in the same visit.
  private readonly seen = signal<ReadonlySet<string>>(new Set())
  private kept: readonly HomeRange[] = []
  private readonly readIds = computed<ReadonlySet<string>>(() => {
    const { posts, end } = this.all.value
    if (this.kept.length === 0) return this.seen.value
    const ids = new Set(this.seen.value)
    const at = new Map(posts.map((s, i) => [s.id, i]))
    for (const [newest, oldest] of this.kept) {
      const from = at.get(newest)
      // The list is not down there yet. With the end known, that post is gone:
      // when in doubt, not read.
      const to = at.get(oldest) ?? (end === -1 ? posts.length - 1 : -1)
      if (from !== undefined) for (const s of posts.slice(from, to + 1)) ids.add(s.id)
    }
    return ids
  })

  /** The reader went past these posts. */
  see(ids: readonly string[]): void {
    const seen = this.seen.peek()
    const more = ids.filter((id) => !seen.has(id))
    if (!this.place.peek() || more.length === 0) return
    this.seen.value = new Set([...seen, ...more])
    this.saveSeen()
  }

  /** The reader is at the end: all above it is read. */
  seeAll(): void { this.see(this.above.peek().map((s) => s.id)) }

  private saveSeen(): void {
    const { posts, end } = this.all.peek()
    const rows = new Set(this.above.peek().map((s) => s.id))
    // While the list is not down to the end, what was kept can go on under it.
    const read = end === -1 ? this.seen.peek() : this.readIds.peek()
    const ranges: [string, string][] = []
    let open = false
    for (const { id } of posts) {
      // A post with no row ends a range: it can have one after a reload.
      if (!rows.has(id) || !read.has(id)) open = false
      else if (open) ranges.at(-1)![1] = id
      else {
        ranges.push([id, id])
        open = true
      }
    }
    const all = end === -1 ? [...this.kept, ...ranges] : ranges
    if (all.length > 0) noteHomeSeen(this.userKey, all)
  }

  /** Call when the list has changed: the first posts start the visit. */
  begin(): void {
    const top = this.store.statuses.value[0]
    if (this.started || !top) return
    this.started = true
    this.oldest.value = homeOldestOf(readPrefs(this.userKey))
    // Oldest first, the place moves with the reader: go on from there.
    const place = (this.oldest.value && homePlace(this.userKey)) || homePlaceAtLoad(this.userKey)
    if (!place) {
      // The next visit shows where this was. It is no end: nobody read down to it.
      noteFirstHomeVisit(this.userKey, top)
      this.offerToday.value = true
      return
    }
    this.kept = homeSeenAtLoad(this.userKey)
    this.place.value = place
    // Under the mark of a first visit are posts that nobody saw: they stay.
    this.older.value = place.first === true
    if (!this.oldest.value) {
      noteHomeVisit(this.userKey)
      this.toTop()
    }
    this.look()
  }

  // Newest first, the reader has now seen the top: the next visit ends here.
  private toTop(): void {
    const list = this.store.statuses.value
    const before = homePlace(this.userKey)
    moveHomePlace(this.userKey, list, this.order())
    this.top = list[0] ?? null
    const after = homePlace(this.userKey)
    // Not moved: another tab is further, and that place is not of this one.
    if (!this.left || !samePlace(before, after)) this.left = after
  }

  /** The end is on the screen: everything above it is read. */
  reached(): void {
    if (!this.place.value) return
    this.read = true
    this.toTop()
  }

  /** Oldest first: call before new posts are applied. They follow the last row, and all rows stay. */
  join(): void {
    this.joined.value = { known: new Set(this.posts.map((s) => s.id)), rows: new Set(this.trail.peek().map((s) => s.id)) }
    this.rows.value = Infinity
  }

  /** Oldest first: the reader went past this post, so it and all under it in time are read. */
  passed(id: string): void {
    const { posts } = this.all.peek()
    const at = posts.findIndex((s) => s.id === id)
    if (at === -1) return
    // The real end is not in the list, and all of the list is after it. In
    // feed order the time of one post does not show that.
    const from = this.cutFrom.peek()
    const stored = homePlace(this.userKey)
    // Another tab has read past this post.
    const seen = posts.findIndex((s) => s.id === stored?.id)
    if (seen !== -1 && seen <= at) return
    if (from && samePlace(from, stored)) {
      startHomeAt(this.userKey, placeAt(posts[at]!))
      startHomeVisitAt(this.userKey, from)
      this.saveSeen()
    } else moveHomePlace(this.userKey, posts.slice(at), this.order())
  }

  /** The "Oldest first" choice, kept for the account. */
  choose(oldest: boolean): void {
    batch(() => {
      updatePrefs(this.userKey, { homeOldest: oldest })
      this.oldest.value = oldest
      if (this.cutFrom.value) this.endAt(this.cutFrom.value)
      if (!oldest) this.toTop()
      // The place moves with the reader now: from the end of this visit, if no
      // other tab has gone on.
      else if (!this.read && this.place.value && samePlace(this.left, homePlace(this.userKey))) startHomeAt(this.userKey, this.place.value)
      this.saveSeen()
      this.look()
    })
  }

  /**
   * The new posts are on top now. The end goes up to the top before them when
   * the rest is read, or when this visit is as old as one that a reload ends.
   */
  applied(): void {
    if (!this.place.value) return
    if (this.oldest.value || this.read || Date.now() - this.since >= HOME_VISIT_MS) {
      const before = !this.oldest.value && this.top ? placeAt(this.top) : homePlace(this.userKey)
      this.endAt(before ?? this.cutFrom.value ?? this.place.value)
      this.read = false
      this.since = Date.now()
    }
    startHomeVisitAt(this.userKey, this.place.value)
    if (!this.oldest.value) this.toTop()
    this.look()
  }

  private endAt(place: HomePlace): void {
    this.cutFrom.value = null
    this.place.value = place
  }

  startFromToday(): void {
    batch(() => {
      this.endAt(startHomeFromToday(this.userKey))
      this.older.value = false
      this.read = false
      if (!this.oldest.value) this.toTop()
      this.saveSeen()
      this.look()
    })
  }

  // The end is too far back: the list starts after `last`, which stays with
  // the older posts under the end. The stored place moves only with the reader.
  private cut(last: Status): void {
    const place = this.place.value!
    this.cutFrom.value = place
    this.place.value = { ...placeAt(last), ...(place.first ? { first: true as const } : {}), ...(place.today ? { today: true as const } : {}) }
  }

  // Offers to skip what is from before today, and reads on to the end so the
  // line can say a real number.
  private look(): void {
    const { posts, end } = this.all.value
    const open = end === -1
    const old = (end === -1 ? posts : posts.slice(0, end)).some((s) => !isToday(s.createdAt))
    this.offerToday.value = !startsToday(this.place.value) && (open || old)
    this.rows.value = OLDEST_STEP
    this.joined.value = null
    this.stopped.value = null
    const mine = ++this.looks
    this.upward.value = this.oldest.value && end !== -1
    this.looking.value = this.oldest.value && open
    if (!open) return
    void this.store.readAhead(() => this.all.value.end !== -1, HOME_LIMIT).then((read) => {
      if (mine !== this.looks) return
      batch(() => {
        const { posts, end } = this.all.value
        if (end === -1) {
          this.stopped.value = read ? 'far' : 'failed'
          if (this.oldest.value && read && posts.length > 1) this.cut(posts.at(-1)!)
        }
        this.upward.value = this.oldest.value && this.all.value.end !== -1
        this.looking.value = false
      })
    })
  }
}

const samePlace = (a: HomePlace | null, b: HomePlace | null) => a?.id === b?.id && a?.time === b?.time

/** The place of "Start from today", on that same day. */
const startsToday = (place: HomePlace | null) => place?.today === true && isToday(place.time)

function isToday(iso: string): boolean {
  return new Date(iso).toDateString() === new Date().toDateString()
}
