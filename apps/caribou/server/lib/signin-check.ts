import { cannotTell, createRequestLimits, getHandleResolver, normalizeHandle } from './handle-resolver.js'
import { GuardRefusal, isDnsNotFound } from './ssrf-guard.js'
import { PAGE_TIMEOUT_MS, fetchUpstream, normalizeHost, parseJson } from './upstream-fetch.js'

/** One count for a client's checks and starts: each can ask another server. */
export const signinLimits = createRequestLimits({ perMinute: 30 })

/**
 * What a name that a reader typed is. Both can be true, and both false. Null:
 * could not tell (no answer in time, a refusal, a failure). That is not a
 * "no", so the form asks the reader then.
 */
export interface SigninCheck { mastodon: boolean | null; bluesky: boolean | null }

// Every server with Mastodon's API has one of these. v1 is the old one.
async function hasMastodonApi(host: string): Promise<boolean | null> {
  try {
    for (const path of ['/api/v2/instance', '/api/v1/instance']) {
      const res = await fetchUpstream(`https://${host}${path}`, { timeoutMs: PAGE_TIMEOUT_MS })
      if (res.status === 404) continue
      if (!res.ok) return cannotTell(res.status) ? null : false
      return isInstance(res.body)
    }
    return false
  } catch (err) {
    // No such host, or an address this server does not ask: a sure no.
    return isDnsNotFound(err) || err instanceof GuardRefusal ? false : null
  }
}

function isInstance(body: string): boolean {
  try {
    const about = parseJson<{ domain?: unknown; uri?: unknown } | null>(body)
    return typeof about?.domain === 'string' || typeof about?.uri === 'string'
  } catch {
    return false // some other site's page
  }
}

async function isBlueskyHandle(name: string): Promise<boolean | null> {
  const handle = normalizeHandle(name)
  if (!handle) return false
  try {
    const did = await getHandleResolver().find(handle)
    return did === undefined ? null : did !== null
  } catch {
    return null // every lookup slot is taken
  }
}

/** Null when `raw` cannot be a host name; then nothing is asked. */
export async function checkSigninName(raw: string): Promise<SigninCheck | null> {
  const host = normalizeHost(raw)
  if (!host) return null
  const [mastodon, bluesky] = await Promise.all([hasMastodonApi(host), isBlueskyHandle(host)])
  return { mastodon, bluesky }
}
