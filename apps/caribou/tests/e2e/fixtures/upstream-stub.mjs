// Loaded into a test server with `node --import`. It answers the server's
// own requests to `example.social` with fixed data, so a spec can check what
// the server paints from an instance without a real one. Every other request
// goes out as usual. Test-only: nothing in the app loads this file.
import { fakeHosts } from './_fake-hosts.mjs'

const HOST = 'example.social'

const account = {
  id: 'a1', username: 'alice', acct: 'alice', display_name: 'Alice Example',
  avatar: '', avatar_static: '', url: `https://${HOST}/@alice`, header: '', header_static: '',
  note: '', followers_count: 0, following_count: 0, statuses_count: 2, locked: false, bot: false,
  discoverable: true, created_at: '2024-01-01T00:00:00.000Z', fields: [], emojis: [],
}

// Two posts per tag, with the tag in their ids and text, so a spec can tell
// one tag's list from another's. A `max_id` page is empty.
function tagTimeline(tag, maxId) {
  if (maxId) return []
  const slug = encodeURIComponent(tag.toLowerCase())
  return ['2', '1'].map((n) => ({
    id: `${slug}-${n}`, uri: `https://${HOST}/@alice/${slug}-${n}`, url: `https://${HOST}/@alice/${slug}-${n}`,
    created_at: '2024-01-01T00:00:00.000Z', account,
    content: `<p>post ${n} about <a href="https://${HOST}/tags/${slug}" class="mention hashtag" rel="tag">#<span>${tag}</span></a></p>`,
    visibility: 'public', sensitive: false, spoiler_text: '', media_attachments: [], emojis: [],
    mentions: [], tags: [{ name: tag.toLowerCase(), url: `https://${HOST}/tags/${slug}` }],
    reblogs_count: 0, favourites_count: 0, replies_count: 0, language: 'en',
  }))
}

// The local timeline: two posts with polls, as the API sends them without a
// token (no `voted`, no `own_votes`). `polls-ssr.spec.ts` reads it.
export function pollPosts() {
  const base = {
    created_at: '2024-01-01T00:00:00.000Z', account, visibility: 'public', sensitive: false,
    spoiler_text: '', media_attachments: [], emojis: [], mentions: [], tags: [],
    reblogs_count: 0, favourites_count: 0, replies_count: 0, language: 'en',
  }
  return [
    { ...base, id: 'poll-open', uri: `https://${HOST}/@alice/poll-open`, url: `https://${HOST}/@alice/poll-open`,
      content: '<p>Tea or coffee?</p>',
      poll: { id: 'p-open', expires_at: '2099-01-01T00:00:00.000Z', expired: false, multiple: false,
        votes_count: 4, voters_count: 4, emojis: [],
        options: [{ title: 'Tea 🍵', votes_count: 3 }, { title: 'Coffee', votes_count: 1 }] } },
    { ...base, id: 'poll-ended', uri: `https://${HOST}/@alice/poll-ended`, url: `https://${HOST}/@alice/poll-ended`,
      content: '<p>Pick your days</p>',
      poll: { id: 'p-ended', expires_at: '2024-01-02T00:00:00.000Z', expired: true, multiple: true,
        votes_count: 6, voters_count: 4, emojis: [],
        options: [{ title: 'Monday', votes_count: 4 }, { title: 'Friday', votes_count: 2 }] } },
  ]
}

const bob = { ...account, id: 'b1', username: 'bob', acct: 'bob', display_name: 'Bob Example', url: `https://${HOST}/@bob` }

function post(id, author, over = {}) {
  return {
    id, uri: `https://${HOST}/@${author.username}/${id}`, url: `https://${HOST}/@${author.username}/${id}`,
    created_at: '2024-01-01T00:00:00.000Z', account: author, content: `<p>post ${id}</p>`,
    visibility: 'public', sensitive: false, spoiler_text: '', media_attachments: [], emojis: [],
    mentions: [], tags: [], reblogs_count: 0, favourites_count: 0, replies_count: 0, language: 'en',
    ...over,
  }
}

// Posts that quote another (Mastodon 4.5), for quotes-ssr.spec.ts. The
// quoted text carries markup the server must clean.
const STATUSES = {
  'quoting-1': post('quoting-1', account, {
    content: '<p>look at this</p><p class="quote-inline">RE: <a href="https://example.social/@bob/quoted-1">link</a></p>',
    quote: { state: 'accepted', quoted_status: post('quoted-1', bob, {
      content: '<p onclick="bad()">the quoted words</p><p class="quote-inline">RE: <a href="https://example.social/@carol/quoted-0">inner</a></p>',
      quote: { state: 'accepted', quoted_status_id: 'quoted-0' },
    }) },
  }),
  'quoting-cw': post('quoting-cw', account, {
    quote: { state: 'accepted', quoted_status: post('quoted-cw', bob, { spoiler_text: 'Spoilers ahead', sensitive: true, content: '<p>hidden words</p>' }) },
  }),
  'context-down': post('context-down', bob),
  'has-private-reply': post('has-private-reply', bob),
  // A display name that reads as markup, for page-data-ssr.spec.ts.
  'markup-name': post('markup-name', { ...bob, display_name: 'Bob <!--<script> & </script>' }),
  'quoting-pending': post('quoting-pending', account, { quote: { state: 'pending', quoted_status: null } }),
}

// Threads for conversation.spec.ts: three people, then one from another
// server, then one of many people.
const carol = { ...account, id: 'c1', username: 'carol', acct: 'carol@far.example.com', display_name: 'Carol Example', url: 'https://far.example.com/@carol' }
const picture = { id: 'm1', type: 'image', url: `https://${HOST}/m1.png`, preview_url: `https://${HOST}/m1.png`, remote_url: null, description: 'a quay', blurhash: null, meta: { original: { width: 400, height: 300 } } }
const talk = (root, author, people) => {
  STATUSES[root] = post(root, author, { replies_count: people.length, in_reply_to_id: null })
  CONTEXTS[root] = people.map((p, i) => post(`${root}-${i + 1}`, p, {
    in_reply_to_id: root, ...(i === 1 ? { media_attachments: [picture], content: '<p>a <a href="https://example.org/">link</a> here</p>' } : {}),
  }))
}
const CONTEXTS = {}
talk('talk', account, [bob, account, carol])
talk('talk-far', carol, [bob])
talk('talk-many', account, Array.from({ length: 24 }, (_, i) => ({ ...bob, id: `p${i}`, username: `p${i}`, acct: `p${i}`, display_name: `Person ${i}` })))

const ok = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

function answer(url) {
  if (url.pathname === '/api/v1/timelines/public' && url.searchParams.get('local') === 'true') {
    const body = url.searchParams.get('max_id') ? [] : pollPosts()
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  // Public, for page-data-ssr.spec.ts: two posts with quiet hours between them.
  if (url.pathname === '/api/v1/timelines/public') {
    return ok(url.searchParams.get('max_id') ? []
      : [post('after-quiet', bob, { created_at: '2024-01-01T09:07:00.000Z' }), post('before-quiet', account, { created_at: '2024-01-01T05:00:00.000Z' })])
  }
  const m = /^\/api\/v1\/timelines\/tag\/([^/]+)$/.exec(url.pathname)
  if (m) return ok(tagTimeline(decodeURIComponent(m[1]), url.searchParams.get('max_id')))
  const s = /^\/api\/v1\/statuses\/([^/]+)(\/context)?$/.exec(url.pathname)
  // For thread-token.spec.ts: a post whose context the server cannot read.
  if (s && s[1] === 'context-down' && s[2]) return new Response('{"error":"down"}', { status: 500 })
  const found = s && STATUSES[decodeURIComponent(s[1])]
  if (found) return ok(s[2] ? { ancestors: [], descendants: CONTEXTS[found.id] ?? [] } : found)
  return new Response('{"error":"not stubbed"}', { status: 404 })
}

// `polls-ssr.spec.ts` also imports this file for its data, in Playwright's own
// process, where these hosts are never asked.
await fakeHosts({ [HOST]: answer })
