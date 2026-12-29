import { getRequestHost, getRequestProtocol, type H3Event } from 'nitro/h3'

/**
 * The URL that the reader asked for. The proxy in front of us ends https and
 * tells the scheme in `X-Forwarded-Proto`; without it every URL would read as
 * http. The host is the `Host` header, never `X-Forwarded-Host`.
 *
 * The path is as sent. `event.url` has some of its `%` codes decoded
 * (`/%40alice` is `/@alice`), but the browser's router reads the address as
 * it is, and the two must choose the same page.
 */
export function requestURL(event: H3Event): URL {
  const path = event.req.url.replace(/^[a-z][a-z\d+.-]*:\/\/[^/?#]*/i, '')
  return new URL(`${getRequestProtocol(event, { xForwardedProto: true })}://${getRequestHost(event)}${path}`)
}
