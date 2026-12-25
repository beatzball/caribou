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
  // The lists of the front page. `front-lists.ts` keeps them longer.
  POPULAR:             60_000,
  // Bluesky's label definitions change rarely (spec 7.4: refresh hourly).
  BLUESKY_LABEL_DEFS: 3_600_000,
} as const

/**
 * An upstream answer that was not 2xx. The message is the same as before
 * (`upstream <status> <url>`); `status` and `retryAfter` (the raw
 * `Retry-After` header, or null) let a caller tell a 429 from the rest.
 * `needsToken`: a 422 to a feed read (`cachedFetch`, `feed`).
 */
export class UpstreamError extends Error {
  constructor(readonly status: number, readonly retryAfter: string | null, url: string, readonly needsToken = false) {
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

/**
 * A refusal of a feed (/local, /public, a tag): a 401, a 403, or the 422
 * that asks for a token. Only for feeds: other pages read `isRefusal`.
 */
export function isFeedRefusal(err: unknown): boolean {
  return isRefusal(err) || (err instanceof UpstreamError && err.needsToken)
}

/** The most JSON text (in characters) that the answers in the cache may come from. */
export const MAX_CACHED_CHARS = 32 * 1024 * 1024

// `ttlAutopurge`: an answer leaves the memory when its time is over, also
// when nobody asks for it again. Exported for the tests.
export const answers = new LRUCache<string, { value: unknown }>({
  max: 5_000, maxSize: MAX_CACHED_CHARS, ttlAutopurge: true,
})
const inflight = new Map<string, Promise<unknown>>()
// A refusal is kept this long, by URL (host and path): a host that refused
// this server is not asked again on every visit, Back or tab click.
export const REFUSAL_TTL_MS = 60_000
const refusals = new LRUCache<string, { error: UpstreamError; expiresAt: number }>({ max: 1_000 })

/**
 * The JSON at `url`, kept for `ttlMs`. The host is checked before any
 * connection (`fetchUpstream`). `fixedHost` is for a host that the operator
 * set, never for one that a visitor can name. `feed` is for a public feed:
 * Mastodon answers one with a 422 when its admin turned off reading without
 * an account. The text that says so is not read (`ssrf-guard.ts` drops the
 * body of an error), so the read itself says what its 422 means.
 */
export async function cachedFetch<T>(url: string, ttlMs: number, opts: { fixedHost?: boolean; feed?: boolean } = {}): Promise<T> {
  const cached = answers.get(url)
  if (cached) return cached.value as T
  const refused = refusals.get(url)
  if (refused && refused.expiresAt > Date.now()) throw refused.error

  const existing = inflight.get(url)
  if (existing) return existing as Promise<T>

  const promise = (async () => {
    try {
      const res = opts.fixedHost ? await fetchFixedHost(url) : await fetchUpstream(url, { timeoutMs: PAGE_TIMEOUT_MS })
      // Never cached: an error or a 429 is asked again next time. Only a
      // refusal is kept, for REFUSAL_TTL_MS.
      if (!res.ok) {
        const error = new UpstreamError(res.status, res.retryAfter, url, opts.feed === true && res.status === 422)
        if (isFeedRefusal(error)) refusals.set(url, { error, expiresAt: Date.now() + REFUSAL_TTL_MS })
        throw error
      }
      const value = parseJson<T>(res.body)
      answers.set(url, { value }, { ttl: ttlMs, size: res.body.length })
      return value
    } finally {
      inflight.delete(url)
    }
  })()

  inflight.set(url, promise)
  return promise as Promise<T>
}
