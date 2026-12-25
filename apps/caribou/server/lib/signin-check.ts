import { createRequestLimits, getHandleResolver, normalizeHandle } from './handle-resolver.js'
import { PAGE_TIMEOUT_MS, fetchUpstream, normalizeHost, parseJson } from './upstream-fetch.js'

/** One count for a client's checks and starts: each can ask another server. */
export const signinLimits = createRequestLimits({ perMinute: 30 })

/** What a name that a reader typed is. Both can be true, and both false. */
export interface SigninCheck { mastodon: boolean; bluesky: boolean }

// Every server with Mastodon's API has one of these. v1 is the old one.
async function hasMastodonApi(host: string): Promise<boolean> {
  try {
    for (const path of ['/api/v2/instance', '/api/v1/instance']) {
      const res = await fetchUpstream(`https://${host}${path}`, { timeoutMs: PAGE_TIMEOUT_MS })
      if (res.status === 404) continue
      if (!res.ok) return false
      const about = parseJson<{ domain?: unknown; uri?: unknown } | null>(res.body)
      return typeof about?.domain === 'string' || typeof about?.uri === 'string'
    }
  } catch { /* no such server, or it does not answer */ }
  return false
}

async function isBlueskyHandle(name: string): Promise<boolean> {
  const handle = normalizeHandle(name)
  try {
    return handle !== null && await getHandleResolver().resolve(handle) !== null
  } catch {
    return false
  }
}

/** Null when `raw` cannot be a host name; then nothing is asked. */
export async function checkSigninName(raw: string): Promise<SigninCheck | null> {
  const host = normalizeHost(raw)
  if (!host) return null
  const [mastodon, bluesky] = await Promise.all([hasMastodonApi(host), isBlueskyHandle(host)])
  return { mastodon, bluesky }
}
