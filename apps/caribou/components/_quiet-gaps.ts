import type { Status } from '@beatzball/caribou-mastodon-client'

/** Quiet time shorter than this gets no line. */
export const QUIET_MS = 3 * 3_600_000

/**
 * The quiet time above each post of `list` (newest first), by post id, where
 * it is `QUIET_MS` or more. `shows` says which posts have a row; the time
 * above a post with no row goes to the next one that has.
 *
 * A list can hold a post out of its time (it came late, or it is a repost).
 * So the quiet time is between the oldest post above and the newest post
 * under: no post of the list is ever inside it.
 */
export function quietGaps(list: readonly Status[], shows: (s: Status) => boolean): ReadonlyMap<string, number> {
  const times = list.map((s) => Date.parse(s.createdAt))
  const newestFrom = [...times]
  for (let i = times.length - 2; i >= 0; i--) newestFrom[i] = Math.max(times[i]!, newestFrom[i + 1]!)
  const gaps = new Map<string, number>()
  let oldestAbove = Infinity
  let longest = 0
  let first = true
  for (const [i, s] of list.entries()) {
    if (i > 0) longest = Math.max(longest, oldestAbove - newestFrom[i]!)
    oldestAbove = Math.min(oldestAbove, times[i]!)
    if (!shows(s)) continue
    if (!first && longest >= QUIET_MS) gaps.set(s.id, longest)
    first = false
    longest = 0
  }
  return gaps
}

const many = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`

/** "Nobody posted for 4 hours 7 minutes": the two largest units, never more than it was. */
export function quietText(ms: number): string {
  const minutes = Math.floor(ms / 60_000)
  const hours = Math.floor(minutes / 60)
  const [a, b] = hours >= 24
    ? [many(Math.floor(hours / 24), 'day'), hours % 24 && many(hours % 24, 'hour')]
    : [many(hours, 'hour'), minutes % 60 && many(minutes % 60, 'minute')]
  return `Nobody posted for ${a}${b ? ` ${b}` : ''}`
}
