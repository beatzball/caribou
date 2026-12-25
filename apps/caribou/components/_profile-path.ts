// Caribou's own profile page for an account. Every `/@acct@host` path is
// built here: the status card's author link, boost line and mentions, and the
// notifications list.
//
// `acct` is relative to the instance the data came from: a local account has
// no `@host` part, so add the host. The rules, in order (spec 8.4):
//
// 1. An acct with a host is used as it is.
// 2. Else the host given.
// 3. Else the host of the account's `url` (http or https only).
// 4. Else a bare `/@name`, but never with a dot: a bare dotted name is a
//    Bluesky handle route now. A dotted name links to a search for it.
export function profilePath(acct: string, host: string, url?: string | null): string {
  if (acct.includes('@')) return `/@${acct}`
  const known = host || hostOf(url)
  if (known) return `/@${acct}@${known}`
  if (acct.includes('.')) return `/search?q=${encodeURIComponent(`@${acct}`)}`
  return `/@${acct}`
}

function hostOf(url: string | null | undefined): string {
  if (!url) return ''
  try {
    const u = new URL(url)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.host : ''
  } catch {
    return ''
  }
}

interface AnyAccount {
  acct: string
  url?: string | null | undefined
  bluesky?: { did: string; handleInvalid: boolean } | undefined
}

/**
 * The profile path for an account of either network (spec 6.3 seam 9,
 * 8.4). A Bluesky account is `/@<handle>`, never with a host, or
 * `/@<did>` when its handle is not valid. A Mastodon account is
 * `profilePath(acct, host)`.
 */
export function accountPath(account: AnyAccount, host: string): string {
  const b = account.bluesky
  if (b) return `/@${b.handleInvalid ? b.did : account.acct}`
  return profilePath(account.acct, host, account.url)
}

// The id a post has on its author's own server, from its web address there:
// Mastodon's is `https://<host>/@<name>/<digits>`. Null for any other shape;
// a Misskey or Friendica server has no Mastodon id to ask for.
export function originId(url: string | null | undefined): string | null {
  if (!hostOf(url)) return null
  return /^\/@[^/]+\/(\d{1,30})\/?$/.exec(new URL(url!).pathname)?.[1] ?? null
}

/**
 * The thread link for a post of either network. A Bluesky post is
 * `/@<handle or did>/<rkey>`, the rkey being the last part of its AT URI.
 *
 * A Mastodon post is `/@<name>@<host>/<encoded id>`, the id being the one of
 * the server that made the list (README, "Post addresses"):
 * 1. A local author takes `host`, else the host of the account's url. With
 *    neither, the link is a bare `/@<name>/<id>`; for a dotted name (spec
 *    8.4: that is a Bluesky route) it is the post's own `url` on its server
 *    when that is an http(s) URL, else `null` (no link).
 * 2. A post by an author on another server also has `?origin=<id there>`,
 *    when its `url` shows one, so that a visitor can read it from there.
 *
 * A path starts with `/`; anything else is an outside URL.
 */
export function postPath(post: {
  id: string; account: AnyAccount; url?: string | null | undefined; bluesky?: { uri: string } | undefined
}, host = ''): string | null {
  if (post.bluesky) {
    const rkey = post.bluesky.uri.slice(post.bluesky.uri.lastIndexOf('/') + 1)
    return `${accountPath(post.account, '')}/${encodeURIComponent(rkey)}`
  }
  const { acct, url } = post.account
  const id = encodeURIComponent(post.id)
  if (acct.includes('@')) {
    const origin = originId(post.url)
    return `/@${acct}/${id}${origin && origin !== post.id ? `?origin=${origin}` : ''}`
  }
  const known = host || hostOf(url)
  if (known) return `/@${acct}@${known}/${id}`
  if (!acct.includes('.')) return `/@${acct}/${id}`
  return hostOf(post.url) ? new URL(post.url!).href : null
}

/** The accessible name of a time link that leaves Caribou (`postPath`). */
export function outsidePermalinkName(time: string): string {
  return `${time}, opens this post on its own server in a new tab`
}
