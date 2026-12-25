import { defineNitroPlugin } from 'nitropack/runtime'
import { describeError } from '../lib/page-error.js'
import { getStorage, removeExpiredStates } from '../lib/storage.js'

const HOUR_MS = 60 * 60 * 1000

// A sign-in that nobody finishes leaves its state file behind. Remove the
// expired ones at start and every hour.
export default defineNitroPlugin((nitroApp) => {
  const sweep = () => {
    removeExpiredStates(getStorage()).catch((err: unknown) => {
      console.warn(`[caribou] could not remove old sign-in states: ${describeError(err)}`)
    })
  }
  sweep()
  const timer = setInterval(sweep, HOUR_MS)
  timer.unref()
  nitroApp.hooks.hook('close', () => clearInterval(timer))
})
