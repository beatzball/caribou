import type { Page } from '@playwright/test'

// A signed-in Mastodon Home of three invented posts, for the writer specs.
const S = 'example.social'
export const face = (bg: string, fg: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="${bg}"/><circle cx="24" cy="18" r="8" fill="${fg}"/><path d="M6 48q18-32 36 0z" fill="${fg}"/></svg>`)}`
const person = (id: string, name: string, note: string, bg: string, fg: string) => ({
  id, username: id, acct: id, display_name: name, avatar: face(bg, fg), avatar_static: face(bg, fg), url: `https://${S}/@${id}`,
  header: '', header_static: '', note: `<p>${note}</p>`, followers_count: 120, following_count: 80, statuses_count: 400,
  locked: false, bot: false, discoverable: true, created_at: '2024-01-01T00:00:00.000Z', fields: [], emojis: [],
})
const ALICE = person('alice', 'Alice', 'Me.', '#244a66', '#ffd27a')
const MAREN = person('maren', 'Maren Aas', 'Deckhand on the night ferry. I post the crossing, the weather, and who left their umbrella.', '#10253f', '#ff8a5c')
const ODD = person('odd', 'Odd Lien', 'I count lights from the kitchen.', '#2b2350', '#ffd27a')
const INES = person('ines', 'Ines Duarte', 'Harbour log.', '#1c6b5a', '#e8efe9')
const post = (id: string, by: typeof ALICE, text: string) => ({
  id, uri: `https://${S}/@${by.id}/${id}`, url: `https://${S}/@${by.id}/${id}`, created_at: '2026-12-25T05:52:00.000Z', account: by,
  content: `<p>${text}</p>`, visibility: 'public', sensitive: false, spoiler_text: '', media_attachments: [], mentions: [], tags: [], emojis: [],
  reblogs_count: 11, favourites_count: 48, replies_count: 2, favourited: false, reblogged: false, bookmarked: false, language: 'en', in_reply_to_id: null,
})
const POSTS = [
  post('103', MAREN, 'The last night ferry to Little Skerry sails on 31 January. Eleven people were on board tonight.'),
  post('102', ODD, 'Counted nine lights from the kitchen. There used to be fourteen.'),
  post('101', INES, 'I can bring the winter log to the meeting.'),
]

/** Signs in and answers the reader's server. Returns the ids asked for in the side bar. */
export async function writerHome(page: Page, theme = 'dark') {
  const asked = { rel: [] as string[], known: [] as string[], notes: [] as string[], failNote: false }
  const notes: Record<string, string> = { maren: 'Night ferry. Has the winter log.' }
  await page.addInitScript(([s, t]) => {
    const key = `alice@${s}`
    localStorage.setItem('caribou.users', JSON.stringify([[key, { userKey: key, server: s, token: 'T', vapidKey: '', account: null, createdAt: 1 }]]))
    localStorage.setItem('caribou.activeUserKey', JSON.stringify(key))
    localStorage.setItem(`caribou.prefs.${key}`, JSON.stringify({ theme: t }))
  }, [S, theme] as const)
  await page.route(`https://${S}/api/**`, (route) => {
    const u = new URL(route.request().url())
    const ids = u.searchParams.getAll('id[]')
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (u.pathname === '/api/v2/notifications') return json({}, 404)
    if (u.pathname.endsWith('/verify_credentials')) return json(ALICE)
    const relationship = (id: string) => ({
      id, following: id !== 'odd', followed_by: true, showing_reblogs: true, notifying: false, languages: [], blocking: false, blocked_by: false,
      muting: false, muting_notifications: false, requested: false, requested_by: false, domain_blocking: false, endorsed: false, note: notes[id] ?? '',
    })
    const about = /accounts\/([^/]+)\/note$/.exec(u.pathname)?.[1]
    if (about) {
      if (asked.failNote) return json({ error: 'down' }, 500)
      notes[about] = (route.request().postDataJSON() as { comment: string }).comment
      asked.notes.push(`${about}: ${notes[about]}`)
      return json(relationship(about))
    }
    if (u.pathname.endsWith('/relationships')) {
      asked.rel.push(...ids)
      return json(ids.map(relationship))
    }
    if (u.pathname.endsWith('/familiar_followers')) {
      asked.known.push(...ids)
      return json(ids.map((id) => ({ id, accounts: id === 'maren' ? [ODD, INES] : [] })))
    }
    const older = ['max_id', 'min_id', 'since_id'].some((k) => u.searchParams.has(k))
    return json(u.pathname.includes('/timelines/') && !older ? POSTS : [])
  })
  await page.goto('/home')
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await page.locator('litro-outlet > :not([hidden]) caribou-status-card').nth(2).waitFor()
  return asked
}

/**
 * Notes each request with `words` in its address (path, decoded query,
 * hash) or its headers, and, apart, each with them in its body.
 */
export function watchFor(page: Page, words: string) {
  const sent = { addresses: [] as string[], bodies: [] as string[] }
  page.on('request', (r) => {
    const u = new URL(r.url())
    let path = u.pathname + u.hash
    try { path = decodeURIComponent(path) } catch { /* as it is */ }
    const address = [r.url(), path, ...[...u.searchParams].flat(), ...Object.values(r.headers())]
    if (address.some((part) => part.includes(words))) sent.addresses.push(`${r.method()} ${r.url()}`)
    if (r.postData()?.includes(words)) sent.bodies.push(`${r.method()} ${r.url()}`)
  })
  return sent
}
