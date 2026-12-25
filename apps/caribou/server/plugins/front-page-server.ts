import { defineNitroPlugin } from 'nitropack/runtime'
import { frontPageServerWarning } from '../lib/front-page-server.js'

export default defineNitroPlugin(() => {
  const warning = frontPageServerWarning()
  if (warning) console.warn(warning)
})
