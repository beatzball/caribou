import { describe, expect, it } from 'vitest'
import type { Status } from '@beatzball/caribou-mastodon-client'
import { TRAIL_MAX, trailLabels, trailPlaces, trailPrints } from '../_trail.js'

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

  it('a busy hour is cut in shorter times', () => {
    // 46 posts, one a minute: 12:00 and then 11:59 to 11:15.
    expect(trailPrints(every(46, 1), TRAIL_MAX).map((p) => p.count)).toEqual([1, 5, 5, 5, 5, 5, 5, 5, 5, 5])
    // 100 posts in one minute have no times to go by.
    const prints = trailPrints(every(100, 0.005), TRAIL_MAX)
    expect(prints.length).toBeGreaterThan(20)
    expect(prints.length).toBeLessThanOrEqual(TRAIL_MAX)
    expect(total(prints)).toBe(100)
  })

  it('a post out of its time does not move the line back and forth', () => {
    expect(trailPrints(posts([0, 500, 10, 20]), 9).map((p) => (NOON - p.at) / MIN)).toEqual([0, 10, 10, 20])
  })
})

it('oldest first, the prints go the other way', () => {
  const list = every(60, 10)
  const prints = trailPrints([...list].reverse(), TRAIL_MAX, true)
  expect(prints.map((p) => p.count)).toEqual([5, 6, 6, 6, 6, 6, 6, 6, 6, 6, 1])
  expect(prints.map((p) => p.index).slice(0, 3)).toEqual([0, 5, 11])
  const y = trailPlaces(prints, 0, 100, 5)
  expect([y[0], y[10]]).toEqual([0, 100])
  expect(y).toEqual([...y].sort((a, b) => a - b))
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

describe('trailLabels', () => {
  const labels = (minutesAgo: number[], bottom = 800, today = NOON) => {
    const prints = trailPrints(posts(minutesAgo), 99)
    const places = trailPlaces(prints, 0, bottom, 16)
    return [...trailLabels(prints, places, today)].sort((a, b) => a[0] - b[0]).map(([i, kind]) => ({ i, kind, y: places[i]! }))
  }
  const apart = (list: { y: number }[]) => Math.min(...list.slice(1).map((l, i) => l.y - list[i]!.y))

  it('many prints get about one time for each 100 px', () => {
    const list = labels(Array.from({ length: 40 }, (_, i) => i * 17))
    expect(list.length).toBeGreaterThan(4)
    expect(list.length).toBeLessThan(10)
    expect(apart(list)).toBeGreaterThanOrEqual(100)
  })

  it('the first print of a new day always has one, and none is closer than 40 px', () => {
    // An hour apart, from noon: midnight is print 12, so 11 PM (13) is the day before.
    const list = labels(Array.from({ length: 40 }, (_, i) => i * 60))
    expect(list.filter((l) => l.kind === 'day').map((l) => l.i)).toEqual([13, 37])
    expect(apart(list)).toBeGreaterThanOrEqual(40)
  })

  it('names the day at the top when the newest post is not from today', () => {
    expect(labels([0, 200], 800, NOON + 864e5)[0]).toMatchObject({ i: 0, kind: 'day' })
  })
})
