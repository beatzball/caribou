import { createError, defineEventHandler, readBody, setResponseHeader } from 'nitro/h3'
import { clientIp } from '../../../lib/client-ip.js'
import { isSameOrigin } from '../../../lib/same-origin.js'
import { checkSigninName, signinLimits } from '../../../lib/signin-check.js'

// Is the name in the sign-in field a Mastodon server or a Bluesky handle?
// The form asks once, on Continue, and only when the text can be both.
export default defineEventHandler(async (event) => {
  if (!isSameOrigin(event)) throw createError({ statusCode: 403, statusMessage: 'cross-site request' })
  if (!signinLimits.allow(clientIp(event))) throw createError({ statusCode: 429, statusMessage: 'too many requests' })
  const body = await readBody<{ name?: unknown }>(event)
  const found = typeof body?.name === 'string' ? await checkSigninName(body.name) : null
  if (!found) throw createError({ statusCode: 400, statusMessage: 'not a name' })
  setResponseHeader(event, 'cache-control', 'no-store')
  return found
})
