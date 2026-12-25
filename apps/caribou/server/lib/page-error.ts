import type { Failed } from './page-data-types.js'
import { UpstreamError, isFeedRefusal } from './upstream-cache.js'

/** An error for the server log, on one line: no query string, no answer text. */
export function describeError(err: unknown): string {
  if (err instanceof UpstreamError) return `status ${err.status}`
  if (!(err instanceof Error)) return 'unknown error'
  const { code, cause } = err as { code?: unknown; cause?: { code?: unknown } }
  return [err.name, code ?? cause?.code, JSON.stringify(err.message.slice(0, 200))].filter(Boolean).join(' ')
}

/** Whether a server said that what it was asked for does not exist, or not any more. */
export function isMissing(err: unknown): boolean {
  return err instanceof UpstreamError && (err.status === 404 || err.status === 410)
}

/**
 * The page data of a feed that `host` refused (`isFeedRefusal`), or null for
 * any other error. Only the 422 says for sure that the feed needs a sign-in.
 * A 401 or a 403 can also be a block of this server's address, so it goes to
 * the log for the operator.
 */
export function feedRefusal(route: string, host: string, err: unknown): { kind: 'refused'; needsToken: boolean } | null {
  if (!isFeedRefusal(err)) return null
  const { needsToken } = err as UpstreamError
  if (!needsToken) console.warn(`[caribou] ${route}: ${host} refused the feed, maybe a block of this server: ${describeError(err)}`)
  return { kind: 'refused', needsToken }
}

/**
 * The page data of a page that could not load. The reason goes to the log:
 * the page data is public, and an error can say things about this server.
 * `missing` only when every server that was asked said that the thing in the
 * address is not there: a crawler may drop a page after a 404.
 */
export function pageError(route: string, host: string, err: unknown, missing = false): Failed {
  console.warn(`[caribou] ${route}: could not read ${host}: ${describeError(err)}`)
  return { kind: 'error', message: 'Could not load this page.', ...(missing ? { missing: true } : {}) }
}
