import { createError, defineEventHandler, getHeader, readBody, setResponseStatus } from 'nitro/h3'
import { clientIp } from '../../lib/client-ip.js'
import { createRequestLimits } from '../../lib/handle-resolver.js'
import { describeError } from '../../lib/page-error.js'
import { resolveOrigin } from '../../lib/public-origin.js'
import { isSameOrigin } from '../../lib/same-origin.js'
import { getStorage } from '../../lib/storage.js'
import { plainUserAgent, readVisit, sendVisit, umamiEvent, visitorCode } from '../../lib/visit-count.js'
import { visitTarget } from '../../lib/visit-target.js'

const limits = createRequestLimits({ perMinute: 60 })

// One page view (README, "Counting visits"). The answer never waits for Umami.
export default defineEventHandler(async (event) => {
  const target = visitTarget()
  if (!target) throw createError({ statusCode: 404, statusMessage: 'not counting' })
  if (!isSameOrigin(event)) throw createError({ statusCode: 403, statusMessage: 'cross-site request' })
  // The browser checks these too. A "no" in the request itself always wins,
  // and comes before anything that looks at the address.
  setResponseStatus(event, 204)
  const userAgent = plainUserAgent(getHeader(event, 'user-agent') ?? '')
  if (!userAgent || getHeader(event, 'dnt') === '1' || getHeader(event, 'sec-gpc') === '1') return ''
  const ip = clientIp(event)
  if (!limits.allow(ip)) throw createError({ statusCode: 429, statusMessage: 'too many requests' })
  // A browser always sends the length of a text body, and Node holds it to that.
  const length = Number(getHeader(event, 'content-length'))
  if (!(length > 0 && length <= 200)) throw createError({ statusCode: 413, statusMessage: 'too large' })
  const visit = readVisit(await readBody(event).catch(() => null))
  if (!visit) throw createError({ statusCode: 400, statusMessage: 'not a visit' })
  const hostname = new URL(resolveOrigin(event)).hostname
  void visitorCode(getStorage(), ip, userAgent)
    .then((code) => sendVisit(target, umamiEvent(target, visit, { ip, userAgent, code, hostname })))
    .catch((err: unknown) => { console.warn(`[caribou] visits: could not make a code: ${describeError(err)}`) })
  return ''
})
