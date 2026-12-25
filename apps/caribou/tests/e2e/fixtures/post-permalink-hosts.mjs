// Loaded into the test server of `post-permalink.spec.ts` with `node --import`:
// a home server and an author's server, which know one post by two ids.
import { fakeHosts } from './_fake-hosts.mjs'

const HOME = 'example.social'
const AUTHOR = 'author.example.com'

const post = (id, name, host, text, { acct = name, originId = id } = {}) => ({
  id, uri: `https://${host}/users/${name}/statuses/${originId}`, url: `https://${host}/@${name}/${originId}`,
  created_at: '2024-01-01T00:00:00.000Z', content: `<p>${text}</p>`,
  account: {
    id: `${name}-1`, username: name, acct, display_name: name, url: `https://${host}/@${name}`,
    avatar: '', avatar_static: '', header: '', header_static: '', note: '', fields: [], emojis: [],
    followers_count: 0, following_count: 0, statuses_count: 1, locked: false, bot: false,
    discoverable: true, created_at: '2024-01-01T00:00:00.000Z',
  },
  visibility: 'public', sensitive: false, spoiler_text: '', media_attachments: [], emojis: [], mentions: [], tags: [],
  reblogs_count: 0, favourites_count: 0, replies_count: 0, language: 'en',
})

const listed = post('99', 'carol', AUTHOR, 'words of carol, by home', { acct: `carol@${AUTHOR}`, originId: '7' })
const POSTS = {
  [HOME]: { 99: listed, 55: post('55', 'mallory', HOME, 'words of mallory') },
  [AUTHOR]: { 7: post('7', 'carol', AUTHOR, 'words of carol, by the author'), 9: post('9', 'mallory', AUTHOR, 'words of mallory') },
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const answer = (host) => (url) => {
  const m = /^\/api\/v1\/statuses\/([^/]+)(\/context)?$/.exec(url.pathname)
  // The author's server gives post 8 to nobody without a token.
  if (m && host === AUTHOR && m[1] === '8') return json({ error: 'refused' }, 401)
  if (m && POSTS[host][m[1]]) return json(m[2] ? { ancestors: [], descendants: [] } : POSTS[host][m[1]])
  if (host === HOME && url.pathname === '/api/v1/timelines/public') return json(url.searchParams.has('max_id') ? [] : [listed])
  return json({ error: 'Record not found' }, 404)
}

await fakeHosts({ [HOME]: answer(HOME), [AUTHOR]: answer(AUTHOR) })
