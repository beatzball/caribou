// The lists of popular posts on the front page (app README, "The front
// page"). Every visitor gets the same ones: nothing about the reader is read
// or sent. This module is small, so that a page can ask it at once:
// `front-posts.ts` brings jsdom and the atproto SDK, and loads with a list.

import type { FrontPost, FrontPosts } from '../../components/_front-post.js'
import { frontPageServer } from './front-page-server.js'

export const FRONT_POSTS = 6
/** A list is asked for again after this. */
export const FRESH_MS = 5 * 60_000
/** While a new list does not come, the last one shows for this long at most. */
export const KEEP_MS = 60 * 60_000
/** After a failure, no request for this long. */
export const REST_MS = 60_000

/**
 * One shared list. A call answers at once with what is there, and asks for
 * a new list in the background when this one is old. It never throws.
 */
export function sharedList<T>(load: () => Promise<T[]>): () => T[] {
  let list: T[] = []
  let at = -Infinity
  let restUntil = 0
  let pending = false
  return () => {
    const age = Date.now() - at
    if (age >= FRESH_MS && !pending && Date.now() >= restUntil) {
      pending = true
      void load().then((next) => { list = next; at = Date.now() })
        .catch(() => { restUntil = Date.now() + REST_MS })
        .finally(() => { pending = false })
    }
    return age < KEEP_MS ? list : []
  }
}

/** Half of each network, one after the other. A short list is filled up from the other. */
export function mix(a: FrontPost[], b: FrontPost[]): FrontPost[] {
  const half = FRONT_POSTS / 2
  const fromA = a.slice(0, Math.max(half, FRONT_POSTS - b.length))
  const fromB = b.slice(0, FRONT_POSTS - Math.min(fromA.length, FRONT_POSTS))
  const out: FrontPost[] = []
  for (let i = 0; i < Math.max(fromA.length, fromB.length); i++) out.push(...fromA.slice(i, i + 1), ...fromB.slice(i, i + 1))
  return out
}

const server = frontPageServer() ?? ''
const mastodon = sharedList(async () => (server ? (await import('./front-posts.js')).popularOn(server) : []))
const bluesky = sharedList(async () => (await import('./front-posts.js')).discover())

/**
 * Up to six posts, from what is loaded now. Empty when nothing is: the page
 * then has only the sign-in. The first call, when the server starts, loads
 * the lists (`plugins/front-page-server.ts`).
 */
export function frontPosts(): FrontPosts {
  const m = mastodon(), b = bluesky()
  return { posts: mix(m, b), server: m.length ? server : '' }
}
