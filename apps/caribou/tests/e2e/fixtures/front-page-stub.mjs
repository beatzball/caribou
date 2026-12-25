// Loaded into a test server with `node --import` (front-page.spec.ts): a
// Mastodon server with popular posts, and an AppView with a Discover feed.
import { fakeHosts } from './_fake-hosts.mjs'

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const PIC = 'https://pictures.zz/hill.png'
const at = '2026-01-02T03:04:05.000Z'
const NAMES = ['Alice', 'Bob', 'Carol', 'Dan']
const WORDS = [
  'First bread of the year. The crust sings when it cools.\n\nThe dough rested for a whole night.',
  'The birds came back to the tree behind the house this morning.',
  'Does anyone have a good book about maps?', 'The lake froze last night.',
]

const status = (i, over = {}, account = {}) => ({
  id: `${100 + i}`, uri: `https://popular.zz/@${NAMES[i].toLowerCase()}/${100 + i}`, url: `https://popular.zz/@${NAMES[i].toLowerCase()}/${100 + i}`,
  created_at: at, content: `<p>${WORDS[i].replace('\n\n', '</p><p>')}</p>`, visibility: 'public', sensitive: false, spoiler_text: '',
  media_attachments: i === 1 ? [{ id: 'm', type: 'image', url: PIC, preview_url: PIC, description: 'A hill in snow', meta: { small: { width: 640, height: 320 } } }] : [],
  emojis: [], mentions: [], tags: [], reblog: null, in_reply_to_id: null,
  account: { id: `a${i}`, username: NAMES[i].toLowerCase(), acct: NAMES[i].toLowerCase(), display_name: NAMES[i], url: `https://popular.zz/@${NAMES[i].toLowerCase()}`, avatar: PIC, avatar_static: PIC, emojis: [], noindex: false, indexable: true, discoverable: true, ...account },
  ...over,
})
const entry = (i, text, labels = [], authorLabels = []) => {
  const did = `did:plc:front${i}`
  return { post: {
    uri: `at://${did}/app.bsky.feed.post/3kfront${i}`, cid: `bafyfront${i}`, indexedAt: at, viewer: {}, labels,
    author: { did, handle: `${['erin', 'frank', 'grace', 'heidi', 'ivan', 'judy', 'mallory', 'nora'][i]}.example.com`, displayName: ['Erin', 'Frank', 'Grace', 'Heidi', 'Ivan', 'Judy', 'Mallory', 'Nora'][i], labels: authorLabels },
    record: { $type: 'app.bsky.feed.post', text, createdAt: at }, replyCount: 0, repostCount: 0, likeCount: 0, quoteCount: 0,
  } }
}
const label = (val, did = 'did:plc:ar7c4by46qjdydhdevvrndac') => [{ src: did, uri: 'at://did:plc:x', val, cts: at }]

// Fields that are not text. Each one alone broke the list or the whole page.
const ODD = { toString: null }
const odd = [status(3, {}, { id: 'odd1', display_name: ODD }), status(3, {}, { id: 'odd2', display_name: '', username: ODD }), null]
const never = new Promise(() => {})

// What must stay out. Each has an author of its own, so that no other rule
// (one post for each author) can hide a broken one.
const secret = [
  ['warning', { spoiler_text: 'SECRET warning' }], ['sensitive', { sensitive: true }], ['unlisted', { visibility: 'unlisted' }], ['reply', { in_reply_to_id: '9' }],
  ['noindex', {}, { noindex: true }], ['notindexable', {}, { indexable: false }], ['undiscoverable', {}, { discoverable: false }],
].map(([word, over, account], i) => status(3, { id: `${900 + i}`, content: `<p>SECRET ${word}</p>`, ...over }, { id: word, username: word, acct: word, display_name: `SECRET ${word}`, ...account }))
const popular = (url) => (String(url).includes('/api/v1/trends/statuses') ? json([...odd, ...secret, status(0), status(1), status(2)]) : json({ error: 'not found' }, 404))

await fakeHosts({
  'popular.zz': popular,
  // As long as a part of a name can be, with no place to break it.
  [`${'w'.repeat(63)}.zz`]: popular,
})

const real = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input.url ?? String(input))
  if (url.host !== 'appview.zz') return real(input, init)
  if (process.env.E2E_APPVIEW_HANGS) return never
  if (process.env.E2E_APPVIEW_DOWN) return json({ error: 'down' }, 503)
  if (url.pathname.endsWith('getServices')) return json({ views: [] })
  if (!url.pathname.endsWith('getFeed')) return json({ error: 'NotFound' }, 400)
  return json({ feed: [
    entry(6, 'SECRET labeled post', label('porn')),
    entry(7, 'SECRET hidden author', [], label('!no-unauthenticated', 'did:plc:front7')),
    entry(0, 'I walked along the ridge today. The wind was strong, and the view was worth it.'),
    entry(1, 'Tea first. Then the rest of the day.'), entry(2, 'My cat found the warm spot on the floor again.'),
    entry(3, 'The night train was on time.'), entry(4, 'I planted garlic. See you in July.'), entry(5, 'A quiet day is also a good day.'),
  ] })
}
