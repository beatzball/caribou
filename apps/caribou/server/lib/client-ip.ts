import { getHeader, getRequestIP } from 'nitro/h3'
import type { H3Event } from 'nitro/h3'

/** The last X-Forwarded-For entry (added by the proxy in front of us), else the socket address. For the request limits. */
export function clientIp(event: H3Event): string {
  const xff = getHeader(event, 'x-forwarded-for')
  const last = xff?.split(',').map((s) => s.trim()).filter(Boolean).pop()
  return last ?? getRequestIP(event) ?? 'unknown'
}
