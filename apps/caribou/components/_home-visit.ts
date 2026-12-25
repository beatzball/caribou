import { batch, computed, signal } from '@preact/signals-core'
import type { UserKey } from '@beatzball/caribou-auth'
import type { Status, TimelineOrder } from '@beatzball/caribou-mastodon-client'
import {
  homeOldestOf, homePlace, homePlaceAtLoad, moveHomePlace, noteFirstHomeVisit, placeIndex, readPrefs, startHomeFromToday, startHomeVisitAt,
  updatePrefs,
  type HomePlace, type TimelineStore,
} from '@beatzball/caribou-state'
import { oneSlicePerThread } from './_bluesky-slices.js'
import { uiOf } from './_bluesky-moderation.js'
import { filterVerdict, type FilterContext } from './_status-filter.js'

/** The most posts Home reads to find where the reader stopped. */
export const HOME_LIMIT = 400

/** Oldest first, Home shows this many rows at a time. */
export const OLDEST_STEP = 40

export interface FeedSize {
  /** `first`: a first visit. `more`: the end is not found (yet), so the numbers are the least there is. */
  kind: 'first' | 'more' | 'exact'
  posts: number
  people: number
  minutes: number
  /** Where the posts start: the end, the mark of a first visit, or midnight. */
  since: 'end' | 'first' | 'today'
  /** `HOME_LIMIT` posts are read and the end is not among them. */
  long: boolean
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
    return { posts, complete, end: place ? placeIndex(posts, place, this.order(), complete) : -1 }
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
    const { posts: all, complete, end } = this.all.value
    const posts = this.above.value
    let seconds = 0
    for (const s of posts) {
      if (!this.seconds.has(s.id)) this.seconds.set(s.id, readingSeconds(s))
      seconds += this.seconds.get(s.id)!
    }
    return {
      kind: !place ? 'first' : end === -1 && !complete ? 'more' : 'exact',
      posts: posts.length,
      people: new Set(posts.map((s) => s.account.id)).size,
      minutes: Math.round(seconds / 60),
      since: place?.first ? 'first' : place?.today && isToday(place.time) ? 'today' : 'end',
      long: all.length >= HOME_LIMIT,
    }
  })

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
    this.place.value = place
    // Under the mark of a first visit are posts that nobody saw: they stay.
    this.older.value = place.first === true
    this.look()
  }

  /** The end is on the screen: everything above it is read. */
  reached(): void {
    if (this.place.value) moveHomePlace(this.userKey, this.store.statuses.value, this.order())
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
    if (at !== -1) moveHomePlace(this.userKey, posts.slice(at), this.order())
  }

  /** The "Oldest first" choice, kept for the account. */
  choose(oldest: boolean): void {
    batch(() => {
      updatePrefs(this.userKey, { homeOldest: oldest })
      this.oldest.value = oldest
      this.look()
    })
  }

  /** The new posts are on top now: the end goes up to what was read before them. */
  applied(): void {
    if (!this.place.value) return
    this.place.value = homePlace(this.userKey) ?? this.place.value
    startHomeVisitAt(this.userKey, this.place.value)
    this.look()
  }

  startFromToday(): void {
    batch(() => {
      this.place.value = startHomeFromToday(this.userKey)
      this.older.value = false
      this.look()
    })
  }

  // Offers to skip what is from before today, and reads on to the end so the
  // line can say a real number.
  private look(): void {
    const { posts, complete, end } = this.all.value
    const open = end === -1 && !complete
    const old = (end === -1 ? posts : posts.slice(0, end)).some((s) => !isToday(s.createdAt))
    this.offerToday.value = !this.place.value!.today && (open || old)
    this.rows.value = OLDEST_STEP
    this.joined.value = null
    const mine = ++this.looks
    this.upward.value = this.oldest.value && end !== -1
    this.looking.value = this.oldest.value && open
    if (!open) return
    void this.store.readAhead(() => this.all.value.end !== -1, HOME_LIMIT).finally(() => {
      if (mine !== this.looks) return
      batch(() => {
        this.upward.value = this.oldest.value && this.all.value.end !== -1
        this.looking.value = false
      })
    })
  }
}

function isToday(iso: string): boolean {
  return new Date(iso).toDateString() === new Date().toDateString()
}
