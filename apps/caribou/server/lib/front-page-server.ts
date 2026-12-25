import { normalizeHost } from './upstream-fetch.js'

/**
 * `FRONT_PAGE_SERVER`: the Mastodon server whose popular posts the front page
 * shows. Null when it is not set, or cannot be a public server (the same
 * check as for a name that a reader types).
 */
export function frontPageServer(env: NodeJS.ProcessEnv = process.env): string | null {
  return normalizeHost(env.FRONT_PAGE_SERVER ?? '')
}

/** The one log line at start for a value that is ignored, else null. */
export function frontPageServerWarning(env: NodeJS.ProcessEnv = process.env): string | null {
  if (!env.FRONT_PAGE_SERVER?.trim() || frontPageServer(env)) return null
  return '[caribou] FRONT_PAGE_SERVER is not a server name, so it is ignored. Use a name like mastodon.example.'
}
