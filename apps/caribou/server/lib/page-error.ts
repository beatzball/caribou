import type { Failed } from './page-data-types.js'
import { UpstreamError } from './upstream-cache.js'

/** An error for the server log, on one line: no query string, no answer text. */
export function describeError(err: unknown): string {
  if (err instanceof UpstreamError) return `status ${err.status}`
  if (!(err instanceof Error)) return 'unknown error'
  const { code, cause } = err as { code?: unknown; cause?: { code?: unknown } }
  return [err.name, code ?? cause?.code, JSON.stringify(err.message.slice(0, 200))].filter(Boolean).join(' ')
}

/** The thing that a page asked another server for is not there. */
export class NotThere extends Error {
  override name = 'NotThere'
}

/** Whether `err` says that something does not exist, or not any more. */
export function isMissing(err: unknown): boolean {
  return err instanceof NotThere || (err instanceof UpstreamError && (err.status === 404 || err.status === 410))
}

/**
 * The page data of a page that could not load. The reason goes to the log:
 * the page data is public, and an error can say things about this server.
 */
export function pageError(route: string, host: string, err: unknown, missing = isMissing(err)): Failed {
  console.warn(`[caribou] ${route}: could not read ${host}: ${describeError(err)}`)
  return { kind: 'error', message: 'Could not load this page.', ...(missing ? { missing: true } : {}) }
}
