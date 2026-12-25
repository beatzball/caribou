import { beforeEach, describe, expect, it } from 'vitest'
import { mastodonTimelineOrder, type Status } from '@beatzball/caribou-mastodon-client'
import { toUserKey } from '@beatzball/caribou-auth'
import {
  HOME_VISIT_MS, homePlace, homePlaceAtLoad, moveHomePlace, placeAt, placeIndex, startHomeFromToday,
} from '../home-place.js'
import { prefsKey, updatePrefs } from '../prefs.js'

const alice = toUserKey('alice', 'example.social')
const bob = toUserKey('bob', 'example.social')
const order = mastodonTimelineOrder('home')
const T0 = Date.parse('2026-05-08T12:00:00Z')
const post = (id: string, minutes = Number(id)) =>
  ({ id, createdAt: new Date(T0 + minutes * 60_000).toISOString() }) as unknown as Status
const place = (id: string) => placeAt(post(id), T0 + 9e9)

beforeEach(() => localStorage.clear())

describe('the place on Home', () => {
  it('is null on a first visit, and stays so for a reload in that visit', () => {
    expect(homePlaceAtLoad(alice, T0)).toBeNull()
    moveHomePlace(alice, place('10'), order, T0)
    expect(homePlaceAtLoad(alice, T0 + 60_000)).toBeNull()
    expect(homePlaceAtLoad(alice, T0 + HOME_VISIT_MS)?.id).toBe('10')
  })

  it('a visit starts at the first move, so later moves do not make it longer', () => {
    moveHomePlace(alice, place('10'), order, T0)
    const t = T0 + 2 * HOME_VISIT_MS
    moveHomePlace(alice, place('20'), order, t)
    moveHomePlace(alice, place('30'), order, t + HOME_VISIT_MS - 1)
    expect(homePlaceAtLoad(alice, t + HOME_VISIT_MS - 1)?.id).toBe('10')
    expect(homePlaceAtLoad(alice, t + HOME_VISIT_MS)?.id).toBe('30')
  })

  it('never goes back, by id on Mastodon and by time in feed order', () => {
    moveHomePlace(alice, place('100'), order, T0)
    moveHomePlace(alice, place('99'), order, T0)
    expect(homePlace(alice)?.id).toBe('100')
    moveHomePlace(bob, place('100'), null, T0)
    moveHomePlace(bob, place('99'), null, T0)
    expect(homePlace(bob)?.id).toBe('100')
  })

  it('belongs to one account and keeps its other settings', () => {
    updatePrefs(alice, { theme: 'light' })
    moveHomePlace(alice, place('10'), order, T0)
    expect(homePlace(bob)).toBeNull()
    expect(JSON.parse(localStorage.getItem(prefsKey(alice))!)).toMatchObject({ theme: 'light' })
  })

  it('reads a damaged entry as no place', () => {
    for (const homePlaceValue of ['x', 1, { place: { id: 3, time: 'x' } }, { place: { id: 'a', time: 'no' } }]) {
      updatePrefs(alice, { homePlace: homePlaceValue })
      expect(homePlaceAtLoad(alice, T0)).toBeNull()
    }
  })

  it('"Start from today" goes to midnight, also back, and a reload keeps it', () => {
    moveHomePlace(alice, place('10'), order, T0)
    const today = startHomeFromToday(alice, T0)
    expect(new Date(today.time).getHours()).toBe(0)
    expect(homePlaceAtLoad(alice, T0 + 1000)).toEqual(today)
  })

  it('finds its index: the post, the next one when it is deleted, or the time', () => {
    const list = ['30', '20', '10'].map((id) => post(id))
    expect(placeIndex(list, place('20'), order)).toBe(1)
    expect(placeIndex(list, place('25'), order)).toBe(1)
    expect(placeIndex(list, place('5'), order)).toBe(-1)
    expect(placeIndex(list, place('20'), null)).toBe(1)
    expect(placeIndex(list, place('25'), null)).toBe(1)
    expect(placeIndex(list, { id: null, time: post('15').createdAt }, order)).toBe(2)
  })

  it('a post dated in the future counts as now', () => {
    expect(placeAt(post('1', 1e6), T0).time).toBe(new Date(T0).toISOString())
  })
})
