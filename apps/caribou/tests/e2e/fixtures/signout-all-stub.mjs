// Loaded into a test server with `node --import` (signout-all.spec.ts). Two
// fake Mastodon servers. `fakeHosts` gives no request body or headers, so
// each host has one behavior: `ends.example.com` revokes and then refuses the
// token, `down.example.com` fails the first revoke, `keeps.example.com`
// refuses to revoke.
import { fakeHosts } from './_fake-hosts.mjs'

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json' },
})
const ends = async ({ pathname }) => {
  // Slow enough to see the busy button.
  await new Promise((r) => setTimeout(r, 300))
  return pathname === '/oauth/revoke' ? json(200, {}) : json(401, { error: 'The access token was revoked' })
}
let failed = false

await fakeHosts({
  'ends.example.com': ends,
  'down.example.com': (url) => {
    if (failed) return ends(url)
    failed = true
    return json(503, { error: 'unavailable' })
  },
  'keeps.example.com': () => json(403, { error: 'unauthorized_client' }),
})
