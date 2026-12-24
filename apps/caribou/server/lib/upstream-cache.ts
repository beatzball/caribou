import { LRUCache } from 'lru-cache'
import { PAGE_TIMEOUT_MS, fetchFixedHost, fetchUpstream, parseJson } from './upstream-fetch.js'

export const TTL = {
  PUBLIC_TIMELINE:   15_000,
  STATUS:            60_000,
  THREAD_CONTEXT:    60_000,
  PROFILE:          300_000,
  PROFILE_STATUSES:  60_000,
  // The public AppView answers with `max-age=30` (spec 8.1), for each of
  // the three calls a signed-out Bluesky page makes.
  BLUESKY_PROFILE:     30_000,
  BLUESKY_AUTHOR_FEED: 30_000,
  BLUESKY_THREAD:      30_000,
  // Bluesky's label definitions change rarely (spec 7.4: refresh hourly).
  BLUESKY_LABEL_DEFS: 3_600_000,
} as const

/**
 * An upstream answer that was not 2xx. The message is the same as before
 * (`upstream <status> <url>`); `status` and `retryAfter` (the raw
 * `Retry-After` header, or null) let a caller tell a 429 from the rest.
 */
export class UpstreamError extends Error {
  constructor(readonly status: number, readonly retryAfter: string | null, url: string) {
    super(`upstream ${status} ${url}`)
    this.name = 'UpstreamError'
  }
}

// A server that will not answer this one (a 401 or a 403): often it blocks
// the server's address or asks for a token for every read. The request
// itself is fine, so a reader's own server may still answer it (app README,
// "A refused remote profile").
export function isRefusal(err: unknown): boolean {
  return err instanceof UpstreamError && (err.status === 401 || err.status === 403)
}

const lru = new LRUCache<string, { value: unknown; expiresAt: number }>({ max: 5_000 })
const inflight = new Map<string, Promise<unknown>>()
// A refusal is kept this long, by URL (host and path): a host that refused
// this server is not asked again on every visit, Back or tab click.
export const REFUSAL_TTL_MS = 60_000
const refusals = new LRUCache<string, { error: UpstreamError; expiresAt: number }>({ max: 1_000 })

/**
 * The JSON at `url`, kept for `ttlMs`. The host is checked before any
 * connection (`fetchUpstream`). `fixedHost` is for a host that the operator
 * set, never for one that a visitor can name.
 */
export async function cachedFetch<T>(url: string, ttlMs: number, opts: { fixedHost?: boolean } = {}): Promise<T> {
  const now = Date.now()
  const cached = lru.get(url)
  if (cached && cached.expiresAt > now) return cached.value as T
  const refused = refusals.get(url)
  if (refused && refused.expiresAt > now) throw refused.error

  const existing = inflight.get(url)
  if (existing) return existing as Promise<T>

  const promise = (async () => {
    try {
      const res = opts.fixedHost ? await fetchFixedHost(url) : await fetchUpstream(url, { timeoutMs: PAGE_TIMEOUT_MS })
      // Never cached: an error or a 429 is asked again next time. Only a
      // refusal is kept, for REFUSAL_TTL_MS.
      if (!res.ok) {
        const error = new UpstreamError(res.status, res.retryAfter, url)
        if (isRefusal(error)) refusals.set(url, { error, expiresAt: Date.now() + REFUSAL_TTL_MS })
        throw error
      }
      const value = parseJson<T>(res.body)
      lru.set(url, { value, expiresAt: Date.now() + ttlMs })
      return value
    } finally {
      inflight.delete(url)
    }
  })()

  inflight.set(url, promise)
  return promise as Promise<T>
}
