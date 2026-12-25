import { defineNitroPlugin } from 'nitropack/runtime'
import { setResponseHeaders } from 'h3'
import { securityHeaders } from '../lib/security-headers.js'

// The `request` hook runs before every handler, the static one too, so a
// route can still set its own value.
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('request', (event) => {
    setResponseHeaders(event, securityHeaders(process.env.PUBLIC_BASE_URL))
  })
})
