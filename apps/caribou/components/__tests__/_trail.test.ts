import { describe, expect, it } from 'vitest'
import type { Status } from '@beatzball/caribou-mastodon-client'
import { TRAIL_MAX, trailPlaces, trailPrints } from '../_trail.js'

const MIN = 60_000
// Local time: the hours of the groups are the reader's.
const NOON = new Date(2026, 4, 8, 12, 0).getTime()
const posts = (minutesAgo: number[]) =>
  minutesAgo.map((m, i) => ({ id: String(i), createdAt: new Date(NOON - m * MIN).toISOString() })) as unknown as Status[]
const every = (n: number, step: number) => posts(Array.from({ length: n }, (_, i) => i * step))
const total = (prints: { count: number }[]) => prints.reduce((n, p) => n + p.count, 0)

describe('trailPrints', () => {
  it('one print is one post, up to the limit', () => {
    expect(trailPrints(every(TRAIL_MAX, 10), TRAIL_MAX)).toHaveLength(TRAIL_MAX)
    expect(trailPrints([], TRAIL_MAX)).toEqual([])
  })

  it('more posts are grouped by the hour of the clock', () => {
    const prints = trailPrints(every(60, 10), TRAIL_MAX)
    // 12:00 is alone in its hour, then six posts an hour.
    expect(prints.map((p) => p.count)).toEqual([1, 6, 6, 6, 6, 6, 6, 6, 6, 6, 5])
    expect(prints[1]).toEqual({ index: 1, count: 6, at: NOON - 10 * MIN, named: NOON - 60 * MIN })
  })

  it('too many hours give longer groups, and no post is lost', () => {
    for (const [n, step] of [[400, 30], [400, 300], [400, 1440 * 3]] as const) {
      const prints = trailPrints(every(n, step), 20)
      expect(prints.length).toBeLessThanOrEqual(20)
      expect(prints.length).toBeGreaterThan(5)
      expect(total(prints)).toBe(n)
      expect(prints.every((p, i) => i === 0 || p.index === prints[i - 1]!.index + prints[i - 1]!.count)).toBe(true)
    }
  })

  it('a post out of its time does not move the line back and forth', () => {
    expect(trailPrints(posts([0, 500, 10, 20]), 9).map((p) => (NOON - p.at) / MIN)).toEqual([0, 10, 10, 20])
  })
})

describe('trailPlaces', () => {
  const places = (minutesAgo: number[], gap = 10) => trailPlaces(trailPrints(posts(minutesAgo), 99), 0, 100, gap)
  it('shows true time', () => { expect(places([0, 50, 100])).toEqual([0, 50, 100]) })
  it('pushes only what would overlap', () => {
    expect(places([0, 1, 50, 100])).toEqual([0, 10, 50, 100])
    expect(places([0, 50, 99, 100])).toEqual([0, 50, 90, 100])
  })
  it('stays inside when there is no room for the gap', () => {
    const y = places(Array.from({ length: 41 }, (_, i) => i))
    expect(y[0]).toBe(0)
    expect(y[40]).toBe(100)
  })
  it('posts of one time do not break it', () => {
    expect(places([5, 5])).toEqual([0, 10])
    expect(places([5])).toEqual([0])
  })
})
