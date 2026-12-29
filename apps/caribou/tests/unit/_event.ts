import { H3Event } from 'nitro/h3'

/** A real event for a request to `path`. The test file needs the `node` environment: happy-dom drops `Cookie`. */
export function mockEvent(headers: Record<string, string> = {}, path = '/', method = 'GET'): H3Event {
  return new H3Event(new Request(`http://${headers.host ?? 'caribou.local'}${path}`, { method, headers }))
}

/** The `Set-Cookie` line of `name` that the event sends. */
export const cookieSet = (event: H3Event, name: string): string | undefined =>
  event.res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))

export const cookieHeader = (cookies: Record<string, string>): Record<string, string> =>
  ({ cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ') })
