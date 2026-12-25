import { domainToASCII } from 'node:url'
import { guardedRequest, httpsTransport, isPublicHostName, resolveAddresses } from './ssrf-guard.js'

// The one way this server asks another server for something. The rules, and
// the reasons, are in apps/caribou/README.md, "Requests to other servers".
// Server only: the client build replaces this module with a stub
// (vite.config.ts).

/** The whole request: DNS, connection, every redirect and the body. */
export const PAGE_TIMEOUT_MS = 5_000
export const SIGNIN_TIMEOUT_MS = 10_000
/** The largest body, after decompression. More is a failure, not a cut. */
export const MAX_UPSTREAM_BYTES = 2 * 1024 * 1024

/**
 * The name to use for a server that someone typed or linked to, or null when
 * it cannot be a public server: lower case, an IDN in punycode, no dot at
 * the end. Nothing but a host name: no port, path or user.
 */
export function normalizeHost(raw: string): string | null {
  const name = raw.trim()
  // The URL host parser would read some of these as something else.
  if (/[\s/\\?#@:%[\]]/.test(name)) return null
  const host = domainToASCII(name).replace(/\.$/, '')
  return isPublicHostName(host) ? host : null
}

export interface UpstreamAnswer {
  status: number
  /** A 2xx, as `Response.ok`. */
  ok: boolean
  /** The raw `Retry-After` header, or null. */
  retryAfter: string | null
  body: string
}

/**
 * Asks a server that a visitor can name, through the address check. `form`
 * makes it a POST. A request with a form or a token follows no redirect.
 * `errorBody` also reads the body of a 4xx or 5xx, or gives '' when it cannot.
 */
export async function fetchUpstream(
  url: string,
  opts: { timeoutMs: number; form?: URLSearchParams; token?: string; errorBody?: boolean },
): Promise<UpstreamAnswer> {
  const body = opts.form?.toString()
  const res = await guardedRequest(url, {
    lookup: resolveAddresses,
    transport: httpsTransport,
    signal: AbortSignal.timeout(opts.timeoutMs),
    maxBytes: MAX_UPSTREAM_BYTES,
    ...(opts.errorBody ? { errorBody: true } : {}),
    headers: {
      accept: 'application/json',
      'accept-encoding': 'gzip',
      'user-agent': 'Caribou',
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      ...(body === undefined ? {} : {
        'content-type': 'application/x-www-form-urlencoded;charset=UTF-8',
        'content-length': String(Buffer.byteLength(body)),
      }),
    },
    ...(body === undefined ? {} : { method: 'POST', body }),
  })
  return { status: res.status, ok: res.status >= 200 && res.status < 300, retryAfter: res.retryAfter ?? null, body: res.body }
}

/**
 * Asks a server whose address the operator set (the Bluesky AppView), never
 * one that a visitor can name: there is no address check.
 */
export async function fetchFixedHost(url: string): Promise<UpstreamAnswer> {
  const res = await fetch(url, {
    redirect: 'error', // a 3xx never sends the server to another host
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
  })
  const answer = { status: res.status, ok: res.ok, retryAfter: res.headers.get('retry-after') }
  const reader = res.body?.getReader()
  if (!res.ok || !reader) {
    void reader?.cancel().catch(() => {})
    return { ...answer, body: '' }
  }
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_UPSTREAM_BYTES) {
      void reader.cancel().catch(() => {})
      throw new Error(`body over ${MAX_UPSTREAM_BYTES} bytes`)
    }
    chunks.push(value)
  }
  return { ...answer, body: Buffer.concat(chunks).toString('utf8') }
}

/** The JSON of an answer, without a byte order mark. The parser's own error quotes the body, so it goes no further. */
export function parseJson<T>(body: string): T {
  try {
    return JSON.parse(body.replace(/^\uFEFF/, '')) as T
  } catch {
    throw new Error('the answer is not JSON')
  }
}
