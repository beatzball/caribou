import type { Status } from '@beatzball/caribou-mastodon-client'

/** With more posts than this, one print stands for the posts of an hour or more. */
export const TRAIL_MAX = 45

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
 * The prints of `posts` (newest first), at most `max`. A post out of its time
 * (it came late, or it is a repost) counts at the time of the next newer post
 * under it, so the line only goes back in time.
 */
export function trailPrints(posts: readonly Status[], max: number): Print[] {
  const times = posts.map((s) => Date.parse(s.createdAt))
  for (let i = times.length - 2; i >= 0; i--) times[i] = Math.max(times[i]!, times[i + 1]!)
  if (posts.length <= max) return times.map((at, index) => ({ index, count: 1, at, named: at }))
  let prints: Print[] = []
  for (const hours of [1, 2, 3, 6, 12, 24]) {
    prints = []
    for (const [index, at] of times.entries()) {
      const start = new Date(at)
      const named = start.setHours(Math.floor(start.getHours() / hours) * hours, 0, 0, 0)
      const last = prints[prints.length - 1]
      if (last?.named === named) last.count++
      else prints.push({ index, count: 1, at, named })
    }
    if (prints.length <= max) return prints
  }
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
