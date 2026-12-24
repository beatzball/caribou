import type { H3Event } from 'h3'
import { normalizeHost } from './upstream-fetch.js'
import { getInstance, type InstanceDeps } from './instance-cookie.js'

export type ResolvedInstance =
  | { instance: string; source: 'path' | 'cookie' }
  // `badHost`: the path names a server that cannot be one.
  | { instance: null; badHost?: true }

export async function resolveInstanceForRoute(
  event: H3Event,
  params: { handle?: string },
  deps: InstanceDeps,
): Promise<ResolvedInstance> {
  const handle = params.handle ?? ''
  const m = /^@?[^@]+@([^@/?#]+)$/.exec(handle)
  if (m) {
    const host = normalizeHost(m[1]!)
    return host ? { instance: host, source: 'path' } : { instance: null, badHost: true }
  }
  const cookieHost = await getInstance(event, deps)
  if (cookieHost) return { instance: cookieHost, source: 'cookie' }
  return { instance: null }
}
