import { definePlugin } from 'nitro'
import type { H3Event } from 'nitro/h3'
import { securityHeaders } from '../lib/security-headers.js'

// The `request` hook runs before every handler, the static one too, so a
// route can still set its own value. h3 drops `res.headers` when a handler
// throws and sends `res.errHeaders` instead, so both get them.
// An error answer must not stay in a cache.
export default definePlugin((nitroApp) => {
  nitroApp.hooks.hook('request', (event) => {
    const { res } = event as H3Event
    for (const [name, value] of Object.entries(securityHeaders(process.env.PUBLIC_BASE_URL))) {
      res.headers.set(name, value)
      res.errHeaders.set(name, value)
    }
    res.errHeaders.set('cache-control', 'no-cache')
  })
})
