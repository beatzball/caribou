// Loaded into the test server with `node --import` (remote-profile-refused
// spec). It stands in for a Mastodon server that refuses Caribou's server:
// `refuses.example.com` answers the account lookup but a 401 for the posts, as
// a real server did. Requests to every other host are not changed. The server never reaches the network for this host.

import { fakeHosts } from './fixtures/_fake-hosts.mjs'

const ACCOUNT = {
  id: 'path-7', username: 'carol', acct: 'carol', display_name: 'Carol Path',
  url: 'https://refuses.example.com/@carol', avatar: '', avatar_static: '',
  header: '', header_static: '', note: '', locked: true, bot: false,
  followers_count: 0, following_count: 0, statuses_count: 0,
  created_at: '2024-01-01T00:00:00.000Z', fields: [], emojis: [],
}

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json' },
})

await fakeHosts({
  'refuses.example.com': ({ pathname }) => pathname === '/api/v1/accounts/lookup'
    ? json(200, ACCOUNT)
    : json(401, { error: 'This method requires an authenticated user' }),
})
