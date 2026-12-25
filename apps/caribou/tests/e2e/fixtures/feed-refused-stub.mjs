// Loaded into a test server with `node --import` (feed-refused.spec.ts).
// `refuses.example.com` wants a token for every feed, as a Mastodon server
// does when its admin turned off reading without an account.
// `recovers.example.com` fails the first request and answers the next ones.
import { fakeHosts } from './_fake-hosts.mjs'

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json' },
})

let failed = false

await fakeHosts({
  'refuses.example.com': () => json(422, { error: 'This method requires an authenticated user' }),
  'recovers.example.com': () => {
    if (failed) return json(200, [])
    failed = true
    return json(503, { error: 'unavailable' })
  },
})
