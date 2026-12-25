import { defineNitroPlugin } from 'nitropack/runtime'
import { frontPosts } from '../lib/front-lists.js'
import { frontPageServerWarning } from '../lib/front-page-server.js'

export default defineNitroPlugin(() => {
  const warning = frontPageServerWarning()
  if (warning) console.warn(warning)
  // Loads the lists now, so that they are there for the first visitor.
  frontPosts()
})
