import type { H3Event } from 'nitro/h3'
import { getRouterParams, setResponseStatus } from 'nitro/h3'
import { decodeSegment, routeOf } from '../../components/_bluesky-route.js'
import { blueskySsrEnabled } from './bluesky-flag.js'
import type { ShellInfo } from './page-data-types.js'
import { resolveInstanceForRoute } from './resolve-instance.js'
import { shellInfo } from './shell-info.js'
import { getStorage } from './storage.js'

/** `appview` is set for a Bluesky account. */
export type FollowsPageData = { shell: ShellInfo } & (
  | { kind: 'list'; handle: string; appview: string }
  | { kind: 'not-found' }
)

// Whose list the address names, and which server the browser asks. The
// server reads no list itself (README, "Follower lists").
export async function followsPageData(event: H3Event): Promise<FollowsPageData> {
  const params = getRouterParams(event) as { handle?: string }
  const handle = decodeSegment(String(params.handle ?? ''))
  const resolution = await resolveInstanceForRoute(event, { handle }, { storage: getStorage() })
  const shell = shellInfo(resolution)
  const route = routeOf(handle)
  let appview = ''
  let found = handle !== '' && !('badHost' in resolution)
  if (route.network === 'bluesky' && blueskySsrEnabled()) {
    const bsky = await import('./bluesky-public.js')
    found = bsky.validActor(route.actor)
    appview = bsky.publicAppView()
  }
  if (!found) {
    setResponseStatus(event, 404)
    return { kind: 'not-found', shell }
  }
  return { kind: 'list', shell, handle, appview }
}
