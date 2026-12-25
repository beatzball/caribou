import { getHeader } from 'h3'
import type { H3Event } from 'h3'

/** The last X-Forwarded-For entry (added by the proxy in front of us), else the socket address. For the request limits. */
export function clientIp(event: H3Event): string {
  const xff = getHeader(event, 'x-forwarded-for')
  const last = xff?.split(',').map((s) => s.trim()).filter(Boolean).pop()
  return last ?? event.node.req.socket.remoteAddress ?? 'unknown'
}
