import { batch, computed, signal } from '@preact/signals-core'
import type { UserKey } from '@beatzball/caribou-auth'
import type { Status, TimelineOrder } from '@beatzball/caribou-mastodon-client'
import {
  homePlace, homePlaceAtLoad, moveHomePlace, noteFirstHomeVisit, placeIndex, startHomeFromToday, startHomeVisitAt,
  type HomePlace, type TimelineStore,
} from '@beatzball/caribou-state'
import { oneSlicePerThread } from './_bluesky-slices.js'
import { uiOf } from './_bluesky-moderation.js'
import { filterVerdict, type FilterContext } from './_status-filter.js'

/** The most posts Home reads to find where the reader stopped. */
export const HOME_LIMIT = 400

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

  /** The index in the list of the first post under the end (its length: right after the list), or -1. */
  readonly end = computed(() => this.all.value.end <= this.store.statuses.value.length ? this.all.value.end : -1)

  private readonly above = computed(() => {
    const { posts, end } = this.all.value
    return oneSlicePerThread(end === -1 ? posts : posts.slice(0, end)).filter((s) => counts(s))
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
    const place = homePlaceAtLoad(this.userKey)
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
    if (open) void this.store.readAhead(() => this.all.value.end !== -1, HOME_LIMIT)
  }
}

function isToday(iso: string): boolean {
  return new Date(iso).toDateString() === new Date().toDateString()
}
