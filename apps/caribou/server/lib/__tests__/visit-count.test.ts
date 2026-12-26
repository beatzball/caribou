import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { forgetSecret, readVisit, shortIp, umamiEvent, visitorCode } from '../visit-count.js'
import { visitTarget } from '../visit-target.js'

const ID = '00000000-0000-4000-8000-000000000001'
const TARGET = { url: 'https://umami.example.com/api/send', website: ID }

function store() {
  const map = new Map<string, unknown>()
  return {
    map,
    getItem: async (k: string) => (map.get(k) ?? null) as never,
    setItem: async (k: string, v: unknown) => { map.set(k, v) },
  }
}

describe('visitTarget', () => {
  it('needs both values, a real id and https', () => {
    const ok = { UMAMI_URL: 'https://umami.example.com/', UMAMI_WEBSITE_ID: ID }
    expect(visitTarget(ok)).toEqual(TARGET)
    expect(visitTarget({})).toBeNull()
    expect(visitTarget({ ...ok, UMAMI_WEBSITE_ID: undefined })).toBeNull()
    expect(visitTarget({ ...ok, UMAMI_WEBSITE_ID: 'x' })).toBeNull()
    expect(visitTarget({ ...ok, UMAMI_URL: 'http://umami.example.com' })).toBeNull()
    expect(visitTarget({ ...ok, UMAMI_URL: 'nonsense' })).toBeNull()
  })
})

describe('readVisit', () => {
  it('takes only words from the lists', () => {
    expect(readVisit({ page: 'profile' })).toEqual({ page: 'profile' })
    expect(readVisit({ page: 'post', from: 'bluesky', handle: 'alice' })).toEqual({ page: 'post', from: 'bluesky' })
    for (const bad of [null, 'post', {}, { page: '/@alice' }, { page: 'post', from: 'https://example.com' }, { page: ['post'] }]) {
      expect(readVisit(bad)).toBeNull()
    }
  })
})

describe('shortIp', () => {
  it.each([
    ['203.0.113.77', '203.0.113.0'],
    ['::ffff:203.0.113.77', '203.0.113.0'],
    ['2001:db8:abcd:12:1:2:3:4', '2001:db8:abcd::'],
    ['2001:db8::9', '2001:db8:0::'],
    ['unknown', null],
    ['1.2.3.4:80', null],
  ])('%s is %s', (ip, short) => { expect(shortIp(ip)).toBe(short) })
})

describe('visitorCode', () => {
  beforeEach(forgetSecret)
  afterEach(forgetSecret)
  const at = (day: string) => new Date(`${day}T12:00:00Z`)

  it('is the same on other days of a month, also after a restart, and new the next month', async () => {
    const s = store()
    const first = await visitorCode(s, '203.0.113.77', 'UA', at('2026-12-01'))
    forgetSecret()
    expect(await visitorCode(s, '203.0.113.77', 'UA', at('2026-12-31'))).toBe(first)
    const old = JSON.stringify([...s.map])
    expect(await visitorCode(s, '203.0.113.77', 'UA', at('2027-01-01'))).not.toBe(first)
    // Last month's secret is gone from storage.
    expect(s.map.size).toBe(1)
    expect(JSON.stringify([...s.map])).not.toBe(old)
  })

  it('tells two people behind one short address apart', async () => {
    const s = store()
    const a = await visitorCode(s, '203.0.113.77', 'UA')
    expect(await visitorCode(s, '203.0.113.78', 'UA')).not.toBe(a)
    expect(await visitorCode(s, '203.0.113.77', 'Other')).not.toBe(a)
    expect(a).toMatch(/^[0-9a-f]{32}$/)
  })
})

it('an event holds the short address and never the full one', () => {
  const event = umamiEvent(TARGET, { page: 'profile', from: 'bluesky' }, {
    ip: '203.0.113.77', userAgent: 'UA', code: 'c', hostname: 'caribou.example',
  })
  expect(event).toEqual({ type: 'event', payload: {
    website: ID, hostname: 'caribou.example', url: '/profile', referrer: 'https://bluesky', ip: '203.0.113.0', userAgent: 'UA', id: 'c',
  } })
  expect(umamiEvent(TARGET, { page: 'home' }, { ip: 'unknown', userAgent: 'UA', code: 'c', hostname: 'x.example' }).payload)
    .toMatchObject({ ip: '0.0.0.0', url: '/home' })
})
