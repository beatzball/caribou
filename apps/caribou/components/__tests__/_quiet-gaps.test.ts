import { describe, expect, it } from 'vitest'
import type { Status } from '@beatzball/caribou-mastodon-client'
import { quietGaps, quietText } from '../_quiet-gaps.js'

const H = 3_600_000
const T = Date.parse('2026-05-08T12:00:00Z')
/** A post made `hours` before T. */
const at = (hours: number, id = String(hours)) => ({ id, createdAt: new Date(T - hours * H).toISOString() }) as unknown as Status
const gaps = (list: Status[], hidden: string[] = []) =>
  Object.fromEntries([...quietGaps(list, (s) => !hidden.includes(s.id))].map(([id, ms]) => [id, ms / H]))

describe('quietGaps', () => {
  it('names the post under each quiet time of 3 hours or more', () => {
    expect(gaps([at(0), at(1), at(4), at(6.9), at(12)])).toEqual({ 4: 3, 12: 5.1 })
    expect(gaps([])).toEqual({})
  })

  it('a post out of its time makes no false quiet time', () => {
    // A late post of 8 hours ago between two that are 5 minutes apart.
    expect(gaps([at(0), at(8, 'late'), at(0.1), at(0.2)])).toEqual({})
    // And real quiet time under it still counts, from the post above.
    expect(gaps([at(0), at(5), at(1), at(9)])).toEqual({ 9: 4 })
  })

  it('a post with no row is a post all the same', () => {
    expect(gaps([at(0), at(2, 'x'), at(4)], ['x'])).toEqual({})
    // Its quiet time goes to the next row, the longest one when there are two.
    expect(gaps([at(0), at(4, 'x'), at(9)], ['x'])).toEqual({ 9: 5 })
    // No row above it: no line on top of the list.
    expect(gaps([at(0, 'x'), at(4)], ['x'])).toEqual({})
  })
})

describe('quietText', () => {
  it.each([
    [3 * H, '3 hours'], [4 * H + 7 * 60_000 + 59_000, '4 hours 7 minutes'], [5 * H + 60_000, '5 hours 1 minute'],
    [24 * H, '1 day'], [49 * H, '2 days 1 hour'], [24 * H + 59 * 60_000, '1 day'],
  ])('%d is %s', (ms, text) => { expect(quietText(ms)).toBe(`Nobody posted for ${text}`) })
})
