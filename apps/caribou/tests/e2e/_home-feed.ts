import type { Page } from '@playwright/test'

// A signed-in Home with invented posts, one every ten minutes, newest first.
export const INSTANCE = 'example.social'
export const USER_KEY = `alice@${INSTANCE}`
export const NEWEST = 1000

const NAMES = ['Ines Okafor-Lund', 'Lio Santangelo-Berg', 'Wen Abelard', 'Dov Castellane', 'Yara Brandvold', 'Oona Fairweather', 'Teo Marchetti-Vale']
const TEXTS = [
  'Fog coming in. You can hear the bell but not where it is.',
  'I have a van and an empty upstairs room. How heavy are 308 maps?',
  'Heavier than you think, and lighter than losing them.',
  'On time tonight. Two passengers are playing chess across the aisle and have not spoken since the border.',
  'The lighthouse still turns the wrong way. A player wrote to say that is how you know it is home.',
  'Bread is out at seven. The cat is on the flour again.',
]
const COLORS = ['#1f6f8b', '#8a5a44', '#5b7f3a', '#5a4fa3', '#a34f6d', '#3a6b7f', '#94722c']

export function account(n: number) {
  const username = `person${n}`
  return {
    id: `p${n}`, username, acct: username, display_name: NAMES[n]!,
    avatar: `https://${INSTANCE}/avatar-${n}.svg`, avatar_static: `https://${INSTANCE}/avatar-${n}.svg`,
    url: `https://${INSTANCE}/@${username}`, header: '', header_static: '', note: '',
    followers_count: 0, following_count: 0, statuses_count: 1, locked: false, bot: false,
    discoverable: true, created_at: '2024-01-01T00:00:00.000Z', fields: [], emojis: [],
  }
}

export interface FeedOpts {
  /** The newest post now. A test raises it to make new posts. */
  newest?: number
  /** When post `id` was made (epoch ms). */
  at?: (id: number) => number
  /** What is different in post `id`. */
  post?: (id: number) => Record<string, unknown>
}

export function status(id: number, at: number) {
  const who = account(id % NAMES.length)
  return {
    id: String(id), uri: `${who.url}/${id}`, url: `${who.url}/${id}`,
    created_at: new Date(at).toISOString(), account: who, content: `<p>${TEXTS[id % TEXTS.length]}</p>`,
    visibility: 'public', sensitive: false, spoiler_text: '',
    media_attachments: [], mentions: [], tags: [], emojis: [],
    reblogs_count: id % 4, favourites_count: id % 9, replies_count: id % 3,
    favourited: false, reblogged: false, bookmarked: false, language: 'en', filtered: [],
  }
}

export async function homeFeed(page: Page, opts: FeedOpts = {}) {
  const start = Date.now()
  const feed = { newest: opts.newest ?? NEWEST, requests: 0 }
  const at = opts.at ?? ((id: number) => start - (NEWEST - id) * 10 * 60_000)
  const post = (id: number) => ({ ...status(id, at(id)), ...opts.post?.(id) })
  await page.route('**/avatar-*.svg', (route) => {
    const n = Number(/avatar-(\d)/.exec(route.request().url())![1])
    return route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="${COLORS[n]}"/><circle cx="4" cy="4" r="2" fill="#fff" opacity=".8"/></svg>` })
  })
  await page.route('**/api/v1/timelines/home*', (route) => {
    feed.requests++
    const q = new URL(route.request().url()).searchParams
    const limit = Number(q.get('limit') ?? 20)
    const min = q.get('min_id')
    const max = q.get('max_id')
    const ids: number[] = []
    if (min) for (let id = Math.min(feed.newest, Number(min) + limit); id > Number(min); id--) ids.push(id)
    else for (let id = max ? Number(max) - 1 : feed.newest; id > 0 && ids.length < limit; id--) ids.push(id)
    return route.fulfill({ json: ids.map(post) })
  })
  return { feed, at }
}

/** Signs alice in once, with Home read up to `readTo` in an earlier visit. */
export async function signInAt(page: Page, readTo: { id: number; at: number } | null, prefs: Record<string, unknown> = {}) {
  await page.addInitScript(({ key, server, place, who, prefs }) => {
    if (localStorage.getItem('seeded')) return
    localStorage.setItem('seeded', '1')
    localStorage.setItem('caribou.users', JSON.stringify([[key, { userKey: key, server, token: 'TOKEN', generation: 'G', vapidKey: '', account: who, createdAt: 1 }]]))
    localStorage.setItem('caribou.activeUserKey', JSON.stringify(key))
    localStorage.setItem(`caribou.prefs.${key}`, JSON.stringify({ ...prefs, ...(place ? { homePlace: { place, before: null, at: 1 } } : {}) }))
  }, {
    key: USER_KEY, server: INSTANCE, prefs, who: { ...account(0), id: 'me', username: 'alice', acct: 'alice', display_name: 'Alice Example' },
    place: readTo && { id: String(readTo.id), time: new Date(readTo.at).toISOString() },
  })
}

export async function openHome(page: Page) {
  await page.goto('/home')
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
}
