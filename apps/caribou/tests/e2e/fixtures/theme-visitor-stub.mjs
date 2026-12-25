// Loaded into a test server with `node --import` (theme-visitor.spec.ts): a
// Mastodon server with a popular list, one profile and one thread, all of
// invented people. Every page that a visitor can open has real content.
import { fakeHosts } from './_fake-hosts.mjs'

const HOST = 'popular.zz'
const PICTURES = 'https://pictures.zz'
const ok = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

const person = (id, name, note) => ({
  id, username: name.toLowerCase(), acct: name.toLowerCase(), display_name: `${name} Example`, note: `<p>${note}</p>`,
  url: `https://${HOST}/@${name.toLowerCase()}`, avatar: `${PICTURES}/${id}.svg`, avatar_static: `${PICTURES}/${id}.svg`,
  header: '', header_static: '', followers_count: 128, following_count: 74, statuses_count: 3, locked: false, bot: false,
  discoverable: true, indexable: true, noindex: false, created_at: '2024-01-01T00:00:00.000Z', emojis: [],
  fields: [{ name: 'Garden', value: '<a href="https://example.org/garden">example.org/garden</a>', verified_at: null }],
})
const alice = person('a1', 'Alice', 'I bake bread and count birds. Ask me about <a href="https://example.org/rye">rye</a>.')
const bob = person('b1', 'Bob', 'Maps and trains.')

const post = (id, account, words, over = {}) => ({
  id, uri: `${account.url}/${id}`, url: `${account.url}/${id}`, created_at: '2026-01-02T03:04:05.000Z', account,
  content: `<p>${words}</p>`, visibility: 'public', sensitive: false, spoiler_text: '', media_attachments: [], emojis: [],
  mentions: [], tags: [], reblog: null, in_reply_to_id: null, in_reply_to_account_id: null, edited_at: null,
  reblogs_count: 4, favourites_count: 12, replies_count: 0, language: 'en', ...over,
})
const POSTS = [
  post('101', alice, 'First bread of the year. The crust sings when it cools.', { replies_count: 2 }),
  post('102', alice, 'The birds came back to the tree behind the house. <a href="https://example.org/birds">My list</a> has nine names now.'),
  post('103', bob, 'The night train was on time, and the moon was in every window.'),
]
const REPLIES = [
  post('104', bob, 'How long did it rest?', { in_reply_to_id: '101', in_reply_to_account_id: 'a1' }),
  post('105', alice, 'A whole night, by the cold window.', { in_reply_to_id: '104', in_reply_to_account_id: 'b1' }),
]

await fakeHosts({
  [HOST]: (url) => {
    const { pathname, searchParams } = url
    if (pathname === '/api/v1/trends/statuses') return ok(POSTS)
    if (pathname === '/api/v1/accounts/lookup' && searchParams.get('acct')?.split('@')[0] === 'alice') return ok(alice)
    if (pathname === '/api/v1/accounts/a1') return ok(alice)
    if (pathname === '/api/v1/accounts/a1/statuses') {
      return ok(searchParams.get('max_id') || searchParams.get('pinned') === 'true' ? [] : POSTS.filter((p) => p.account === alice))
    }
    if (pathname === '/api/v1/statuses/101') return ok(POSTS[0])
    if (pathname === '/api/v1/statuses/101/context') return ok({ ancestors: [], descendants: REPLIES })
    return new Response('{"error":"not stubbed"}', { status: 404 })
  },
})
