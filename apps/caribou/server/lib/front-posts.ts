// The popular posts on the front page (app README, "The front page"). Every
// visitor gets the same lists: nothing about the reader is read or sent.
// Load it with a dynamic `import()` inside `pageData`: it brings jsdom and
// the atproto SDK.

import type { Status } from '@beatzball/caribou-mastodon-client'
import type { FrontPost, FrontPosts } from '../../components/_front-post.js'
import { originId, postPath } from '../../components/_profile-path.js'
import { isWholePost } from '../../components/_post-route.js'
import { asksHidden, blueskySsrEnabled, fetchDiscoverFeed } from './bluesky-public.js'
import { frontPageServer } from './front-page-server.js'
import { fetchPopularStatuses } from './mastodon-public.js'
import { plainText } from './sanitize.js'

export const FRONT_POSTS = 6
/** How long a page waits for a list. A slower answer is for the next visitor. */
export const WAIT_MS = 1_000
/** A list is asked for again after this. */
export const FRESH_MS = 5 * 60_000
/** While a new list does not come, the last one shows for this long at most. */
export const KEEP_MS = 15 * 60_000
/** After a failure, no request for this long. */
export const REST_MS = 60_000
// More than are shown: many are left out.
const ASK_FOR = 40

/** One shared list. `get` never throws, and answers within WAIT_MS. */
export function sharedList<T>(load: () => Promise<T[]>): () => Promise<T[]> {
  let list: T[] = []
  let at = -Infinity
  let restUntil = 0
  let pending: Promise<void> | null = null
  const kept = () => (Date.now() - at < KEEP_MS ? list : [])
  return async () => {
    if (Date.now() - at < FRESH_MS) return list
    if (!pending && Date.now() >= restUntil) {
      pending = load().then((next) => { list = next; at = Date.now() })
        .catch(() => { restUntil = Date.now() + REST_MS })
        .finally(() => { pending = null })
    }
    // An older list shows at once; the new one is for the next visitor.
    if (!pending || kept().length) return kept()
    let timer: ReturnType<typeof setTimeout> | undefined
    await Promise.race([pending, new Promise((r) => { timer = setTimeout(r, WAIT_MS) })])
    clearTimeout(timer)
    return kept()
  }
}

/**
 * May every visitor see this post on the front page? Not with a warning, a
 * label of any kind, or an author who asked not to be shown signed out or
 * not to be in search results. A quoted post follows the same rule.
 */
export function fitForAll(post: Status): boolean {
  const { account } = post
  if (post.visibility !== 'public' || post.sensitive || post.spoilerText || post.reblog || post.inReplyToId) return false
  if (account.noindex || account.discoverable === false || account.limited || account.suspended) return false
  if ((account as { indexable?: boolean }).indexable === false) return false
  if (asksHidden(account) || post.bluesky?.labels?.length || account.bluesky?.labels?.length) return false
  if (!post.quote) return true
  const quoted = 'quotedStatus' in post.quote ? post.quote.quotedStatus : null
  // The quoted post itself can be a reply or a boost of nothing: only its
  // author and its warnings count.
  return !!quoted && fitForAll({ ...quoted, inReplyToId: null, quote: null })
}

const https = (url: unknown) => (typeof url === 'string' && /^https:\/\//i.test(url) ? url : '')

function moreOf(post: Status, image: boolean): string {
  const rest = (post.mediaAttachments ?? []).length - (image ? 1 : 0)
  const parts = [
    ...(rest > 0 ? [image ? `${rest} more in the post` : 'Media in the post'] : []),
    ...(post.poll ? ['A poll in the post'] : []),
    ...(post.quote ? ['A quoted post in the post'] : []),
  ]
  return parts.join('. ')
}

function toFrontPost(post: Status, server: string): FrontPost | null {
  const network = post.bluesky ? 'bluesky' : 'mastodon'
  const { account } = post
  // A post from another server opens there by its own id; without one there
  // is no page to open.
  if (network === 'mastodon' && account.acct.includes('@') && !originId(post.url)) return null
  const href = postPath(post, server)
  if (!href?.startsWith('/')) return null
  const first = (post.mediaAttachments ?? []).find((m) => m.type === 'image' && https(m.previewUrl))
  const size = (first?.meta as { small?: { width?: number; height?: number } } | null | undefined)?.small
    ?? (first?.meta as { original?: { width?: number; height?: number } } | null | undefined)?.original
  // Without its size a picture would push the text below it.
  const image = first && size?.width && size.height
    ? { src: https(first.previewUrl), alt: first.description ?? '', width: size.width, height: size.height } : null
  const text = plainText(post.content ?? '')
  if (!text && !image) return null
  const name = (account.emojis ?? []).reduce((n, e) => n.replaceAll(`:${e.shortcode}:`, ''), account.displayName ?? '').trim()
  return {
    network, href, name: name || account.username,
    acct: network === 'mastodon' && !account.acct.includes('@') ? `${account.acct}@${server}` : account.acct,
    avatar: https(account.avatarStatic || account.avatar), text, createdAt: post.createdAt, image, more: moreOf(post, image !== null),
  }
}

function choose(posts: Status[], server: string): FrontPost[] {
  const authors = new Set<string>()
  const out: FrontPost[] = []
  for (const post of Array.isArray(posts) ? posts : []) {
    if (out.length === FRONT_POSTS) break
    if (!isWholePost(post) || authors.has(post.account.id) || !fitForAll(post)) continue
    const card = toFrontPost(post, server)
    if (!card) continue
    authors.add(post.account.id)
    out.push(card)
  }
  return out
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
const mastodon = sharedList(async () => choose(await fetchPopularStatuses({ instance: server, limit: ASK_FOR }), server))
const bluesky = sharedList(async () => choose(await fetchDiscoverFeed(ASK_FOR), ''))

/** Up to six posts. Empty when no list came: the page then has only the sign-in. */
export async function frontPosts(): Promise<FrontPosts> {
  const [m, b] = await Promise.all([server ? mastodon() : [], blueskySsrEnabled() ? bluesky() : []])
  return { posts: mix(m, b), server: m.length ? server : '' }
}
