import type { Status } from '@beatzball/caribou-mastodon-client'

/** With more posts than this, one print stands for the posts of some time. */
export const TRAIL_MAX = 45
/** With fewer prints than this, an hour is too long for one print. */
const FEW = 6

export interface Print {
  /** Its first (newest) post, as an index in the list. */
  index: number
  count: number
  /** When that post was made, for its place on the line (epoch ms). */
  at: number
  /** The time it is named by: the post's own, or the start of its hours. */
  named: number
}

/**
 * The prints of `posts` (newest first, or `oldest` first), at most `max`. A post out of its time
 * (it came late, or it is a repost) counts at the time of the next newer post
 * under it, so the line only goes back in time.
 */
export function trailPrints(posts: readonly Status[], max: number, oldest = false): Print[] {
  if (oldest) {
    return trailPrints([...posts].reverse(), max).reverse().map((p) => ({ ...p, index: posts.length - p.index - p.count }))
  }
  const times = posts.map((s) => Date.parse(s.createdAt))
  for (let i = times.length - 2; i >= 0; i--) times[i] = Math.max(times[i]!, times[i + 1]!)
  if (posts.length <= max) return times.map((at, index) => ({ index, count: 1, at, named: at }))
  const by = (minutes: number): Print[] => {
    const prints: Print[] = []
    for (const [index, at] of times.entries()) {
      const start = new Date(at)
      const slot = Math.floor((start.getHours() * 60 + start.getMinutes()) / minutes) * minutes
      const named = start.setHours(0, slot, 0, 0)
      const last = prints[prints.length - 1]
      if (last?.named === named) last.count++
      else prints.push({ index, count: 1, at, named })
    }
    return prints
  }
  // By the hour. When that says too little (a busy hour), by less.
  let prints = by(60)
  for (const minutes of [30, 15, 5]) {
    if (prints.length >= FEW) break
    const finer = by(minutes)
    if (finer.length > max) break
    prints = finer
  }
  for (const hours of [2, 3, 6, 12, 24]) {
    if (prints.length <= max) break
    prints = by(hours * 60)
  }
  // Most posts in a few minutes: the same number of posts for each print.
  if (prints.length < Math.min(FEW, max)) {
    const size = Math.ceil(posts.length / Math.max(2, max))
    return times.flatMap((at, index) => index % size ? [] : [{ index, count: Math.min(size, posts.length - index), at, named: at }])
  }
  if (prints.length <= max) return prints
  // Posts of very many days: put days together.
  const size = Math.ceil(prints.length / Math.max(1, max))
  return prints.filter((_, i) => i % size === 0).map((p, i) => {
    const group = prints.slice(i * size, (i + 1) * size)
    return { ...p, count: group.reduce((n, g) => n + g.count, 0), named: group[group.length - 1]!.named }
  })
}

/** Where each print is between `top` and `bottom`: its true time, then the least push that keeps `gap` between two. */
export function trailPlaces(prints: readonly Print[], top: number, bottom: number, gap: number): number[] {
  const n = prints.length
  if (n === 0) return []
  const first = prints[0]!.at
  const span = first - prints[n - 1]!.at || 1
  const room = n > 1 ? Math.min(gap, (bottom - top) / (n - 1)) : 0
  const y = prints.map((p) => top + ((first - p.at) / span) * (bottom - top))
  for (let i = 1; i < n; i++) y[i] = Math.max(y[i]!, y[i - 1]! + room)
  y[n - 1] = Math.min(y[n - 1]!, bottom)
  for (let i = n - 2; i >= 0; i--) y[i] = Math.min(y[i]!, y[i + 1]! - room)
  return y
}

const NEAR = 40
const FAR = 100
const MANY = 20

/**
 * The prints that get a time beside them: the first of each new day always
 * (`day`), and between those the first of an hour, not too many.
 */
export function trailLabels(prints: readonly Print[], places: readonly number[], today = Date.now()): Map<number, 'day' | 'hour'> {
  const labels = new Map<number, 'day' | 'hour'>()
  const free = (i: number, kind: 'day' | 'hour', px: number) =>
    [...labels].every(([j, k]) => k !== kind || Math.abs(places[i]! - places[j]!) >= px)
  const dayAt = (i: number) => new Date(i < 0 ? today : prints[i]!.named).toDateString()
  const hourAt = (i: number) => new Date(prints[i]!.named).setMinutes(0, 0, 0)
  for (const i of prints.keys()) if (dayAt(i) !== dayAt(i - 1) && free(i, 'day', NEAR)) labels.set(i, 'day')
  for (const i of prints.keys()) {
    if (i > 0 && hourAt(i) === hourAt(i - 1)) continue
    if (free(i, 'day', NEAR) && free(i, 'hour', prints.length > MANY ? FAR : NEAR)) labels.set(i, 'hour')
  }
  return labels
}
