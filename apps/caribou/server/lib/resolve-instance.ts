import type { H3Event } from 'nitro/h3'
import { handleParts } from '../../components/_post-route.js'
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
  const parts = handleParts(handle)
  // A second `@` names a server, so a handle that is not one is an error; it
  // never falls to the cookie's server.
  if (parts ? parts.host : handle.replace(/^@/, '').includes('@')) {
    const host = parts && normalizeHost(parts.host)
    return host ? { instance: host, source: 'path' } : { instance: null, badHost: true }
  }
  const cookieHost = await getInstance(event, deps)
  if (cookieHost) return { instance: cookieHost, source: 'cookie' }
  return { instance: null }
}
