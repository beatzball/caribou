import { definePlugin } from 'nitro'
import type { H3Event } from 'nitro/h3'
import { entryCacheControl } from '../lib/app-entry.js'

// Nitro serves `/_litro/app.js` from its static handler, which runs before
// any server middleware, and the route rule sets `no-cache` before that. The
// response hook is the one place left that sees the request after both.
export default definePlugin((nitroApp) => {
  nitroApp.hooks.hook('response', (res, event) => {
    const { pathname, searchParams } = (event as H3Event).url
    const cacheControl = entryCacheControl(pathname, searchParams)
    if (cacheControl) res.headers.set('cache-control', cacheControl)
  })
})
