import { definePlugin } from 'nitro'
import { frontPosts } from '../lib/front-lists.js'
import { frontPageServerWarning } from '../lib/front-page-server.js'

export default definePlugin(() => {
  const warning = frontPageServerWarning()
  if (warning) console.warn(warning)
  // Loads the lists now, so that they are there for the first visitor.
  frontPosts()
})
