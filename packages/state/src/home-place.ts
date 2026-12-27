import type { UserKey } from '@beatzball/caribou-auth'
import type { Status, TimelineOrder } from '@beatzball/caribou-mastodon-client'
import { readPrefs, updatePrefs } from './prefs.js'

// Where the next visit to Home ends (README, "The place on Home"). It is
// one entry of the account's prefs, so a sign-out removes it with them.

export interface HomePlace {
  /** The newest post that was seen, or oldest first the last one that was read. Null: `time` alone names the place. */
  id: string | null
  /** When that post was made (ISO). */
  time: string
  /** Made by "Start from today": `time` is the start of that day. */
  today?: true
  /** The top of a first visit. Nobody read down to it, so it hides nothing. */
  first?: true
}

interface Stored {
  place: HomePlace
  /** Where Home ends in this visit. Null: a first visit. */
  before: HomePlace | null
  /** When this visit was first noted (epoch ms). */
  at: number
  /** What was read in this visit. */
  seen?: HomeRange[]
}

/** Posts next to each other on Home: the ids of the newest and the oldest one. */
export type HomeRange = readonly [newest: string, oldest: string]

/**
 * In feed order: this many posts in a row from before the place mean that
 * its own post is gone. Fewer can be posts that came late.
 */
const GONE_AFTER = 40

/**
 * A page load this soon after the visit was noted goes on with the same visit,
 * so a reload does not take away what the reader has on the screen.
 */
export const HOME_VISIT_MS = 30 * 60_000

function placeOf(v: unknown): HomePlace | null {
  const p = v as Partial<HomePlace> | null | undefined
  if (!p || typeof p !== 'object' || typeof p.time !== 'string' || Number.isNaN(Date.parse(p.time))) return null
  if (p.id !== null && typeof p.id !== 'string') return null
  return { id: p.id, time: p.time, ...(p.today === true ? { today: true as const } : {}),
    ...(p.first === true ? { first: true as const } : {}) }
}

function readStored(userKey: UserKey): Stored | null {
  const v = readPrefs(userKey).homePlace as Partial<Stored> | null | undefined
  const place = placeOf(v?.place)
  if (!place) return null
  const seen = (Array.isArray(v?.seen) ? v.seen as unknown[] : []).filter((r): r is HomeRange =>
    Array.isArray(r) && r.length === 2 && r.every((id) => typeof id === 'string'))
  return { place, before: placeOf(v?.before), at: typeof v?.at === 'number' ? v.at : 0, ...(seen.length > 0 ? { seen } : {}) }
}

const sameVisit = (s: Stored, now: number) => now >= s.at && now - s.at < HOME_VISIT_MS

/** Where Home ends for a page that loads now. Null: a first visit, it has no end. */
export function homePlaceAtLoad(userKey: UserKey, now = Date.now()): HomePlace | null {
  const s = readStored(userKey)
  return s && (sameVisit(s, now) ? s.before : s.place)
}

/** What was read before, for a page that loads now and goes on with the same visit. */
export function homeSeenAtLoad(userKey: UserKey, now = Date.now()): readonly HomeRange[] {
  const s = readStored(userKey)
  return s && sameVisit(s, now) ? s.seen ?? [] : []
}

/** Notes what was read in this visit. It goes when the next visit starts. */
export function noteHomeSeen(userKey: UserKey, seen: readonly HomeRange[]): void {
  const s = readStored(userKey)
  if (s) store(userKey, { ...s, seen: [...seen] })
}

/** The place as it is stored now. */
export function homePlace(userKey: UserKey): HomePlace | null {
  return readStored(userKey)?.place ?? null
}

/** The place at a post. A post dated in the future counts as now. */
export function placeAt(s: Status, now = Date.now()): HomePlace {
  const t = Date.parse(s.createdAt)
  return { id: s.id, time: new Date(Number.isNaN(t) ? now : Math.min(t, now)).toISOString() }
}

const store = (userKey: UserKey, homePlace: Stored) => { updatePrefs(userKey, { homePlace }) }

/**
 * A visit starts, also when its top is not new. It ends at the place as it was,
 * and the mark of a first visit is used up. Read `homePlaceAtLoad` before.
 */
export function noteHomeVisit(userKey: UserKey, now = Date.now()): void {
  const s = readStored(userKey)
  if (!s || sameVisit(s, now)) return
  const { first: _, ...place } = s.place
  store(userKey, { place, before: s.place, at: now })
}

/** Marks the top of a first visit, once. The next visit shows where it was. */
export function noteFirstHomeVisit(userKey: UserKey, top: Status, now = Date.now()): void {
  if (!readStored(userKey)) store(userKey, { place: { ...placeAt(top, now), first: true }, before: null, at: now })
}

/**
 * The reader has seen the top of `list`: the place goes there.
 * It never goes back: another tab may have read further.
 */
export function moveHomePlace(userKey: UserKey, list: readonly Status[], order: TimelineOrder, now = Date.now()): void {
  const top = list[0]
  if (!top) return
  const next = placeAt(top, now)
  const s = readStored(userKey)
  if (s) {
    const { id, time } = s.place
    // In feed order a top post can have an older time: its place in the list counts.
    const at = id === null ? -1 : list.findIndex((p) => p.id === id)
    const newer = order && id !== null ? order(top.id, id) < 0
      : at === -1 ? Date.parse(next.time) > Date.parse(time) : at > 0
    if (!newer) return
  }
  store(userKey, s && sameVisit(s, now) ? { ...s, place: next } : { place: next, before: s?.place ?? null, at: now })
}

/** New posts were applied: from now on this visit ends at `end`, also after a reload. */
export function startHomeVisitAt(userKey: UserKey, end: HomePlace, now = Date.now()): void {
  const s = readStored(userKey)
  if (s) store(userKey, { ...s, before: end, at: now })
}

/** From now on this visit ends at `place`, and the next one too until the place moves. */
export function startHomeAt(userKey: UserKey, place: HomePlace, now = Date.now()): void {
  store(userKey, { place, before: place, at: now })
}

/** "Start from today": the place goes to the start of this day, back or forward. */
export function startHomeFromToday(userKey: UserKey, now = Date.now()): HomePlace {
  const place: HomePlace = { id: null, time: new Date(new Date(now).setHours(0, 0, 0, 0)).toISOString(), today: true }
  startHomeAt(userKey, place, now)
  return place
}

/**
 * The index of the first post under the end, or -1 while `list` does not show
 * where that is. When in doubt, a post is above it. `complete`: the timeline
 * has no more posts.
 */
export function placeIndex(list: readonly Status[], place: HomePlace, order: TimelineOrder, complete: boolean): number {
  const { id } = place
  if (id !== null) {
    if (order) return list.findIndex((s) => order(s.id, id) >= 0)
    const at = list.findIndex((s) => s.id === id)
    if (at !== -1) return at
  }
  // Only the time is left. In feed order times are mixed (a late post, a
  // repost), so it takes a long run of older posts to say that the place is
  // passed. The end is then under the last post that is not older.
  const time = Date.parse(place.time)
  const enough = order || complete ? 1 : GONE_AFTER
  let run = 0
  let passed = false
  let end = 0
  for (const [i, s] of list.entries()) {
    if (Date.parse(s.createdAt) < time) run++
    else {
      run = 0
      end = i + 1
    }
    passed ||= run >= enough
  }
  return passed ? end : -1
}
