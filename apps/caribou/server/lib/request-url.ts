import { getRequestURL, type H3Event } from 'nitro/h3'

/**
 * The URL that the reader asked for. The proxy in front of us ends https and
 * tells the scheme in `X-Forwarded-Proto`; without it every URL would read as
 * http. The host is the `Host` header, never `X-Forwarded-Host`.
 */
export function requestURL(event: H3Event): URL {
  return getRequestURL(event, { xForwardedProto: true })
}
