import { defineEventHandler, getQuery, setResponseHeader, setResponseStatus } from 'nitro/h3'
import type { H3Event } from 'nitro/h3'
import { clientIp } from '../../lib/client-ip.js'
import { getHandleResolver, getRequestLimits, normalizeHandle, ResolverBusy } from '../../lib/handle-resolver.js'

// The rules are in apps/caribou/README.md, "Bluesky sign-in endpoints".

function fail(event: H3Event, status: number, error: string, message: string) {
  setResponseStatus(event, status)
  setResponseHeader(event, 'cache-control', 'no-store')
  return { error, message }
}

export default defineEventHandler(async (event) => {
  const handle = normalizeHandle(getQuery(event).handle)
  if (!handle) return fail(event, 400, 'InvalidRequest', 'Invalid handle')

  if (!getRequestLimits().allow(clientIp(event))) return fail(event, 429, 'RateLimitExceeded', 'Too many requests')

  let did: string | null
  try {
    did = await getHandleResolver().resolve(handle)
  } catch (err) {
    if (err instanceof ResolverBusy) return fail(event, 503, 'ServiceUnavailable', 'Too many lookups at once')
    did = null
  }
  if (!did) return fail(event, 400, 'InvalidRequest', 'Unable to resolve handle')
  setResponseHeader(event, 'cache-control', 'public, max-age=60')
  return { did }
})
