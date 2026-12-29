import { createError, defineEventHandler, readBody, setResponseHeader } from 'nitro/h3'
import { clientIp } from '../../lib/client-ip.js'
import { createRequestLimits } from '../../lib/handle-resolver.js'
import { resolveOrigin } from '../../lib/public-origin.js'
import { isSameOrigin } from '../../lib/same-origin.js'
import { readSignoutAll, signoutAll } from '../../lib/signout-all.js'
import { getStorage } from '../../lib/storage.js'

// Each call makes two requests to another server.
const limits = createRequestLimits({ perMinute: 10 })

export default defineEventHandler(async (event) => {
  if (!isSameOrigin(event)) throw createError({ statusCode: 403, statusMessage: 'cross-site request' })
  if (!limits.allow(clientIp(event))) throw createError({ statusCode: 429, statusMessage: 'too many requests' })
  const input = readSignoutAll(await readBody<unknown>(event).catch(() => null))
  if (!input) throw createError({ statusCode: 400, statusMessage: 'not a sign-in' })
  setResponseHeader(event, 'cache-control', 'no-store')
  return { outcome: await signoutAll(input, resolveOrigin(event), { storage: getStorage() }) }
})
