// Chooses the popular posts of the front page (app README, "The front page")
// and makes them ready to show. Only `front-lists.ts` loads it: it brings
// jsdom and the atproto SDK.

import type { Status } from '@beatzball/caribou-mastodon-client'
import type { FrontPost } from '../../components/_front-post.js'
import { originId, postPath } from '../../components/_profile-path.js'
import { isWholePost } from '../../components/_post-route.js'
import { asksHidden, blueskySsrEnabled, fetchDiscoverFeed } from './bluesky-public.js'
import { FRONT_POSTS } from './front-lists.js'
import { fetchPopularStatuses } from './mastodon-public.js'
import { plainText, sanitize } from './sanitize.js'

// More than are shown: many are left out.
const ASK_FOR = 40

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
  // `fetchDiscoverFeed` cleans the HTML it makes; a Mastodon server's is as it came.
  const text = plainText(network === 'bluesky' ? post.content : sanitize(post.content ?? ''))
  if (!text && !image) return null
  const name = (account.emojis ?? []).reduce((n, e) => n.replaceAll(`:${e.shortcode}:`, ''), account.displayName ?? '').trim()
  return {
    network, href, name: name || account.username,
    acct: network === 'mastodon' && !account.acct.includes('@') ? `${account.acct}@${server}` : account.acct,
    avatar: https(account.avatarStatic || account.avatar), text, createdAt: post.createdAt, image, more: moreOf(post, image !== null),
  }
}

/** Every field is what the page needs it to be: the values come from another server. */
function isShowable({ image, ...card }: FrontPost): boolean {
  return Object.values(card).every((v) => typeof v === 'string')
    && (!image || (typeof image.alt === 'string' && [image.width, image.height].every((n) => Number.isFinite(n) && n > 0)))
}

function choose(posts: Status[], server: string): FrontPost[] {
  const authors = new Set<string>()
  const out: FrontPost[] = []
  for (const post of Array.isArray(posts) ? posts : []) {
    if (out.length === FRONT_POSTS) break
    // One odd post (a name that is not text) is left out, and only that one.
    try {
      if (!isWholePost(post) || authors.has(post.account.id) || !fitForAll(post)) continue
      const card = toFrontPost(post, server)
      if (!card || !isShowable(card)) continue
      authors.add(post.account.id)
      out.push(card)
    } catch { /* left out */ }
  }
  return out
}

/** The popular posts of a Mastodon server, ready to show. */
export async function popularOn(server: string): Promise<FrontPost[]> {
  return choose(await fetchPopularStatuses({ instance: server, limit: ASK_FOR }), server)
}

/** Bluesky's Discover feed, ready to show. */
export async function discover(): Promise<FrontPost[]> {
  return blueskySsrEnabled() ? choose(await fetchDiscoverFeed(ASK_FOR), '') : []
}
