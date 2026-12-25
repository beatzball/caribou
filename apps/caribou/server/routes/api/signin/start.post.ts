import { defineEventHandler, readBody, createError } from 'h3'
import { clientIp } from '../../../lib/client-ip.js'
import { createRequestLimits } from '../../../lib/handle-resolver.js'
import { InvalidServer, startSignin, checkMastodonApp, registerMastodonApp } from '../../../lib/signin-start.js'
import { describeError } from '../../../lib/page-error.js'
import { getStorage } from '../../../lib/storage.js'
import { resolveOrigin } from '../../../lib/public-origin.js'
import { setSigninCookie } from '../../../lib/signin-binding.js'
import { isSameOrigin } from '../../../lib/same-origin.js'

// Each start writes a file here and can register an app on another server.
// The same limit as the handle lookup, counted on its own.
const limits = createRequestLimits({ perMinute: 30 })

export default defineEventHandler(async (event) => {
  // Only this site's own form may start a sign-in. A form on another site
  // could otherwise replace the reader's sign-in cookie (and break a sign-in
  // they have open) or make this server register apps on any server.
  if (!isSameOrigin(event)) throw createError({ statusCode: 403, statusMessage: 'cross-site request' })
  if (!limits.allow(clientIp(event))) throw createError({ statusCode: 429, statusMessage: 'too many requests' })
  const body = await readBody<{ server?: string; add?: unknown }>(event)
  if (!body || typeof body.server !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'server is required' })
  }
  const origin = resolveOrigin(event)
  try {
    const { authorizeUrl, nonce } = await startSignin({ server: body.server, origin, add: body.add === true }, {
      storage: getStorage(),
      registerApp: registerMastodonApp,
      checkApp: checkMastodonApp,
    })
    // Binds the state to this browser; the callback checks it.
    setSigninCookie(event, nonce)
    return { authorizeUrl }
  } catch (err) {
    if (err instanceof InvalidServer) throw createError({ statusCode: 400, statusMessage: 'not a server name' })
    // The reason goes to the log only.
    console.warn(`[caribou] sign-in: could not start: ${describeError(err)}`)
    throw createError({ statusCode: 502, statusMessage: 'instance unreachable' })
  }
})
