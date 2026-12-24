import { UpstreamError } from './upstream-cache.js'

/** An error for the server log, on one line: no query string, no answer text. */
export function describeError(err: unknown): string {
  if (err instanceof UpstreamError) return `status ${err.status}`
  if (!(err instanceof Error)) return 'unknown error'
  const { code, cause } = err as { code?: unknown; cause?: { code?: unknown } }
  return [err.name, code ?? cause?.code, JSON.stringify(err.message.slice(0, 200))].filter(Boolean).join(' ')
}

/**
 * The page data of a page that could not load. The reason goes to the log:
 * the page data is public, and an error can say things about this server.
 */
export function pageError(route: string, host: string, err: unknown): { kind: 'error'; message: string } {
  console.warn(`[caribou] ${route}: could not read ${host}: ${describeError(err)}`)
  return { kind: 'error', message: 'Could not load this page.' }
}
