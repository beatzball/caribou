import type * as Guard from '../../server/lib/ssrf-guard.js'

/**
 * The guard module with its two ends on the network replaced: every host
 * resolves to one public address, and the connection is `globalThis.fetch`,
 * which the test stubs. The checks in between are the real ones.
 *
 *   vi.mock('../../server/lib/ssrf-guard.js', async (original) => guardOverFetch(await original()))
 */
export function guardOverFetch(real: typeof Guard): typeof Guard {
  return {
    ...real,
    resolveAddresses: async () => [{ address: '93.184.215.14', family: 4 }],
    httpsTransport: async (req) => {
      const res = await fetch(`https://${req.host}${req.path}`, {
        signal: req.signal,
        ...(req.method ? { method: req.method } : {}),
        ...(req.headers ? { headers: req.headers } : {}),
        ...(req.body === undefined ? {} : { body: req.body }),
      })
      return {
        status: res.status,
        location: res.headers.get('location') ?? undefined,
        retryAfter: res.headers.get('retry-after') ?? undefined,
        body: res.ok || (req.errorBody && res.status >= 400) ? await res.text() : '',
      }
    },
  }
}
