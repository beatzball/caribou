import { batch, computed, signal } from '@preact/signals-core'
import type { UserKey } from '@beatzball/caribou-auth'
import type { Status, TimelineOrder } from '@beatzball/caribou-mastodon-client'
import {
  homePlace, homePlaceAtLoad, moveHomePlace, placeAt, placeIndex, startHomeFromToday,
  type HomePlace, type TimelineStore,
} from '@beatzball/caribou-state'
import { oneSlicePerThread } from './_bluesky-slices.js'
import { uiOf } from './_bluesky-moderation.js'
import { filterVerdict } from './_status-filter.js'

/** The most posts Home reads to find where the reader stopped. */
export const HOME_LIMIT = 400

export interface FeedSize {
  /** `first`: a first visit. `more`: the end is not found (yet). */
  kind: 'first' | 'more' | 'exact'
  posts: number
  people: number
  minutes: number
  /** The posts are the ones of this day ("Start from today"). */
  today: boolean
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

// A post that a filter takes out of Home is not one to count.
const counts = (s: Status) =>
  filterVerdict(s, 'home')?.action !== 'hide' && !uiOf(s.bluesky?.moderation, 'contentList')?.filter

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

  /** The index in the list where the end is, or -1. */
  readonly end = computed(() => this.place.value ? placeIndex(this.store.statuses.value, this.place.value, this.order()) : -1)

  readonly size = computed<FeedSize>(() => {
    const place = this.place.value
    const all = [...this.store.statuses.value, ...this.store.ahead.value]
    const end = place ? placeIndex(all, place, this.order()) : -1
    const posts = oneSlicePerThread(end === -1 ? all : all.slice(0, end)).filter(counts)
    let seconds = 0
    for (const s of posts) {
      if (!this.seconds.has(s.id)) this.seconds.set(s.id, readingSeconds(s))
      seconds += this.seconds.get(s.id)!
    }
    return {
      kind: !place ? 'first' : end === -1 && this.store.hasMore.value ? 'more' : 'exact',
      posts: posts.length,
      people: new Set(posts.map((s) => s.account.id)).size,
      minutes: Math.round(seconds / 60),
      today: place?.today === true && isToday(place.time),
    }
  })

  /** Call when the list has changed: the first posts start the visit. */
  begin(): void {
    const top = this.store.statuses.value[0]
    if (this.started || !top) return
    this.started = true
    const place = homePlaceAtLoad(this.userKey)
    if (!place) {
      // The next visit ends here.
      if (!homePlace(this.userKey)) moveHomePlace(this.userKey, placeAt(top), this.order())
      this.offerToday.value = true
      return
    }
    this.place.value = place
    this.look()
  }

  /** The end is on the screen: everything above it is read. */
  reached(): void {
    const top = this.store.statuses.value[0]
    if (top && this.place.value) moveHomePlace(this.userKey, placeAt(top), this.order())
  }

  /** The new posts are on top now: the end goes up to what was read before them. */
  applied(): void {
    if (!this.place.value) return
    this.place.value = homePlace(this.userKey) ?? this.place.value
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
    const list = this.store.statuses.value
    const place = this.place.value!
    const end = this.end.value
    const open = end === -1 && this.store.hasMore.value
    const old = (end === -1 ? list : list.slice(0, end)).some((s) => !isToday(s.createdAt))
    this.offerToday.value = !place.today && (open || old)
    if (open) void this.store.readAhead(() => this.size.value.kind === 'exact', HOME_LIMIT)
  }
}

function isToday(iso: string): boolean {
  return new Date(iso).toDateString() === new Date().toDateString()
}
