import { beforeEach, describe, expect, it } from 'vitest'
import { mastodonTimelineOrder, type Status } from '@beatzball/caribou-mastodon-client'
import { toUserKey } from '@beatzball/caribou-auth'
import {
  HOME_VISIT_MS, homePlace, homePlaceAtLoad, homeSeenAtLoad, moveHomePlace, noteFirstHomeVisit, noteHomeSeen, noteHomeVisit, placeAt, placeIndex, startHomeFromToday, startHomeVisitAt,
} from '../home-place.js'
import { prefsKey, updatePrefs } from '../prefs.js'

const alice = toUserKey('alice', 'example.social')
const bob = toUserKey('bob', 'example.social')
const order = mastodonTimelineOrder('home')
const T0 = Date.parse('2026-05-08T12:00:00Z')
const post = (id: string, minutes = Number(id)) =>
  ({ id, createdAt: new Date(T0 + minutes * 60_000).toISOString() }) as unknown as Status
const place = (id: string) => placeAt(post(id), T0 + 9e9)
const list = (...ids: string[]) => ids.map((id) => post(id))
// `n` posts from the day before, with ids of their own.
const older = (n: number, from = 0) => Array.from({ length: n }, (_, i) => post(`old${from + i}`, -1440 - from - i))

beforeEach(() => localStorage.clear())

describe('the place on Home', () => {
  it('is null on a first visit; the mark of that visit is not a place that was read', () => {
    expect(homePlaceAtLoad(alice, T0)).toBeNull()
    noteFirstHomeVisit(alice, post('10'), T0)
    expect(homePlaceAtLoad(alice, T0 + 60_000)).toBeNull()
    expect(homePlaceAtLoad(alice, T0 + HOME_VISIT_MS)).toMatchObject({ id: '10', first: true })
    // A later unfinished visit does not move it, and reading does.
    noteFirstHomeVisit(alice, post('20'), T0 + HOME_VISIT_MS)
    expect(homePlace(alice)?.id).toBe('10')
    moveHomePlace(alice, list('20', '10'), order, T0 + HOME_VISIT_MS)
    expect(homePlace(alice)).toEqual(place('20'))
  })

  it('a reload after Apply ends where the page ended before it', () => {
    const t = T0 + 5 * HOME_VISIT_MS
    moveHomePlace(alice, list('100'), order, T0)
    moveHomePlace(alice, list('110', '100'), order, t)
    startHomeVisitAt(alice, homePlace(alice)!, t + 1000)
    moveHomePlace(alice, list('115', '110'), order, t + 2000)
    expect(homePlaceAtLoad(alice, t + 60_000)?.id).toBe('110')
  })

  it('a visit starts at the first move, so later moves do not make it longer', () => {
    moveHomePlace(alice, list('10'), order, T0)
    const t = T0 + 2 * HOME_VISIT_MS
    moveHomePlace(alice, list('20'), order, t)
    moveHomePlace(alice, list('30'), order, t + HOME_VISIT_MS - 1)
    expect(homePlaceAtLoad(alice, t + HOME_VISIT_MS - 1)?.id).toBe('10')
    expect(homePlaceAtLoad(alice, t + HOME_VISIT_MS)?.id).toBe('30')
  })

  it('never goes back, by id on Mastodon and by time in feed order', () => {
    moveHomePlace(alice, list('100'), order, T0)
    moveHomePlace(alice, list('99'), order, T0)
    expect(homePlace(alice)?.id).toBe('100')
    moveHomePlace(bob, list('100'), null, T0)
    moveHomePlace(bob, list('99'), null, T0)
    expect(homePlace(bob)?.id).toBe('100')
  })

  it('belongs to one account and keeps its other settings', () => {
    updatePrefs(alice, { theme: 'light' })
    moveHomePlace(alice, list('10'), order, T0)
    expect(homePlace(bob)).toBeNull()
    expect(JSON.parse(localStorage.getItem(prefsKey(alice))!)).toMatchObject({ theme: 'light' })
  })

  it('what was read belongs to one visit, and a damaged range is left out', () => {
    noteHomeSeen(alice, [['9', '8']])
    expect(homeSeenAtLoad(alice, T0)).toEqual([])
    moveHomePlace(alice, list('10'), order, T0)
    noteHomeSeen(alice, [['9', '8'], ['6', '6']])
    moveHomePlace(alice, list('11', '10'), order, T0 + 1000)
    expect(homeSeenAtLoad(alice, T0 + 2000)).toEqual([['9', '8'], ['6', '6']])
    noteHomeSeen(alice, [['9', '8'], ['6'], 'x', [1, 2]] as never)
    expect(homeSeenAtLoad(alice, T0 + 2000)).toEqual([['9', '8']])
    expect(homeSeenAtLoad(alice, T0 + HOME_VISIT_MS)).toEqual([])
    noteHomeVisit(alice, T0 + HOME_VISIT_MS)
    expect(homeSeenAtLoad(alice, T0 + HOME_VISIT_MS + 1000)).toEqual([])
  })

  it('reads a damaged entry as no place', () => {
    for (const homePlaceValue of ['x', 1, { place: { id: 3, time: 'x' } }, { place: { id: 'a', time: 'no' } }]) {
      updatePrefs(alice, { homePlace: homePlaceValue })
      expect(homePlaceAtLoad(alice, T0)).toBeNull()
    }
  })

  it('"Start from today" goes to midnight, also back, and a reload keeps it', () => {
    moveHomePlace(alice, list('10'), order, T0)
    const today = startHomeFromToday(alice, T0)
    expect(new Date(today.time).getHours()).toBe(0)
    expect(homePlaceAtLoad(alice, T0 + 1000)).toEqual(today)
  })

  it('finds its index on a sorted timeline, also when the post is deleted', () => {
    const l = list('30', '20', '10')
    expect(placeIndex(l, place('20'), order, false)).toBe(1)
    expect(placeIndex(l, place('25'), order, false)).toBe(1)
    expect(placeIndex(l, place('5'), order, false)).toBe(-1)
  })

  it('in feed order looks for the post itself: a late post with an older time is no end', () => {
    const page1 = [post('late', 9), post('repost', 30), post('new', 20)]
    expect(placeIndex(page1, place('10'), null, false)).toBe(-1)
    expect(placeIndex([...page1, post('10')], place('10'), null, false)).toBe(3)
  })

  it('a deleted post in feed order: posts of the same time stay above, and the end holds', () => {
    const above = [post('a', 30), post('late', 5), post('tie', 10)]
    expect(placeIndex([...above, ...older(39)], place('10'), null, false)).toBe(-1)
    expect(placeIndex([...above, ...older(40)], place('10'), null, false)).toBe(3)
    // The post itself wins, wherever it is.
    expect(placeIndex([...above, ...older(40), post('b', 99), post('10')], place('10'), null, false)).toBe(44)
    // A newer post that loads later is above the end too.
    expect(placeIndex([...above, ...older(40), post('b', 99), ...older(3, 40)], place('10'), null, false)).toBe(44)
    expect(placeIndex([...above, ...older(40), post('b', 99)], place('10'), null, false)).toBe(44)
    // The timeline is over: nothing more can come.
    expect(placeIndex([...above, ...older(2)], place('10'), null, true)).toBe(3)
    expect(placeIndex([post('a', 30)], place('10'), null, true)).toBe(-1)
  })

  it('midnight itself is today', () => {
    const today = startHomeFromToday(alice, T0)
    const at = (id: string, ms: number) => ({ id, createdAt: new Date(Date.parse(today.time) + ms).toISOString() }) as unknown as Status
    expect(placeIndex([at('5', 0), at('4', 0), at('3', -1)], today, order, false)).toBe(2)
    // A post from today is above the end, wherever it is in the list.
    expect(placeIndex([at('5', 9), at('4', -9), at('3', 5), at('2', -9)], today, order, false)).toBe(3)
    const yesterday = Array.from({ length: 40 }, (_, i) => at(`y${i}`, -9 - i))
    expect(placeIndex([at('5', 9), ...yesterday, at('3', 5), at('2', -9)], today, null, false)).toBe(42)
  })

  it('in feed order the place moves to a top post with an older time', () => {
    moveHomePlace(bob, list('10'), null, T0)
    moveHomePlace(bob, [post('late', 5), post('10')], null, T0)
    expect(homePlace(bob)?.id).toBe('late')
  })

  it('a post dated in the future counts as now', () => {
    expect(placeAt(post('1', 1e6), T0).time).toBe(new Date(T0).toISOString())
  })
})
