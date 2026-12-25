import type { UserKey } from '@beatzball/caribou-auth'
import type { Status, TimelineOrder } from '@beatzball/caribou-mastodon-client'
import { readPrefs, updatePrefs } from './prefs.js'

// Up to where the reader has read Home (README, "The place on Home"). It is
// one entry of the account's prefs, so a sign-out removes it with them.

export interface HomePlace {
  /** The newest post that was read. Null: `time` alone names the place. */
  id: string | null
  /** When that post was made (ISO). */
  time: string
  /** Made by "Start from today": `time` is the start of that day. */
  today?: true
}

interface Stored {
  place: HomePlace
  /** The place this visit started with. Null: a first visit. */
  before: HomePlace | null
  /** When `place` first moved in this visit (epoch ms). */
  at: number
}

/**
 * A page load this soon after the place moved goes on with the same visit,
 * so a reload does not take away what the reader has on the screen.
 */
export const HOME_VISIT_MS = 30 * 60_000

function placeOf(v: unknown): HomePlace | null {
  const p = v as Partial<HomePlace> | null | undefined
  if (!p || typeof p !== 'object' || typeof p.time !== 'string' || Number.isNaN(Date.parse(p.time))) return null
  if (p.id !== null && typeof p.id !== 'string') return null
  return { id: p.id, time: p.time, ...(p.today === true ? { today: true as const } : {}) }
}

function readStored(userKey: UserKey): Stored | null {
  const v = readPrefs(userKey).homePlace as Partial<Stored> | null | undefined
  const place = placeOf(v?.place)
  if (!place) return null
  return { place, before: placeOf(v?.before), at: typeof v?.at === 'number' ? v.at : 0 }
}

const sameVisit = (s: Stored, now: number) => now >= s.at && now - s.at < HOME_VISIT_MS

/** Where Home ends for a page that loads now. Null: a first visit, it has no end. */
export function homePlaceAtLoad(userKey: UserKey, now = Date.now()): HomePlace | null {
  const s = readStored(userKey)
  return s && (sameVisit(s, now) ? s.before : s.place)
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

/**
 * Everything up to `next` is read. The place never goes back: another tab
 * may have read further.
 */
export function moveHomePlace(userKey: UserKey, next: HomePlace, order: TimelineOrder, now = Date.now()): void {
  const s = readStored(userKey)
  if (s) {
    const newer = order && next.id !== null && s.place.id !== null
      ? order(next.id, s.place.id) < 0
      : Date.parse(next.time) > Date.parse(s.place.time)
    if (!newer) return
  }
  updatePrefs(userKey, { homePlace: s && sameVisit(s, now)
    ? { ...s, place: next }
    : { place: next, before: s?.place ?? null, at: now } satisfies Stored })
}

/** "Start from today": the place goes to the start of this day, back or forward. */
export function startHomeFromToday(userKey: UserKey, now = Date.now()): HomePlace {
  const place: HomePlace = { id: null, time: new Date(new Date(now).setHours(0, 0, 0, 0)).toISOString(), today: true }
  updatePrefs(userKey, { homePlace: { place, before: place, at: now } satisfies Stored })
  return place
}

/** The index of the first post at or below the place, or -1 when `list` does not reach it. */
export function placeIndex(list: readonly Status[], place: HomePlace, order: TimelineOrder): number {
  const { id } = place
  if (id !== null) {
    if (order) return list.findIndex((s) => order(s.id, id) >= 0)
    const at = list.findIndex((s) => s.id === id)
    if (at !== -1) return at
  }
  // The post is gone, or the place is only a time.
  const time = Date.parse(place.time)
  return list.findIndex((s) => Date.parse(s.createdAt) <= time)
}
