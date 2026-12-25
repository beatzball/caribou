import type { Status } from '@beatzball/caribou-mastodon-client'

// What a Mastodon post address names (app README, "Post addresses"):
// `/@<name>@<host>/<id>?origin=<id on host>`. The server and the browser both
// read these rules. `<id>` belongs to the server whose list the link came
// from; `origin` belongs to the author's own server.

/** The `origin` of a post address: digits, as Mastodon's ids are, else null. */
export function originParam(value: unknown): string | null {
  return typeof value === 'string' && /^\d{1,30}$/.test(value) ? value : null
}

/** A host as a URL spells it (lower case, punycode, no dot at the end), or '' when it is none. */
function hostName(host: string): string {
  try {
    return new URL(`https://${host}`).host.replace(/\.$/, '')
  } catch {
    return ''
  }
}

/**
 * `<name>` and `<host>` of a route segment or an `acct`; `host` is '' for a
 * bare name. Null when it is neither: every route reads a handle by this one
 * rule, on the raw text, before a URL parser can read part of it as something
 * else. One `@` at most after the first, and nothing in the host that is not
 * part of a host name.
 */
export function handleParts(handle: string): { name: string; host: string } | null {
  const m = /^@?([^@/?#\\%\s]+)(?:@([^@/?#\\:%\s[\]]+))?$/.exec(handle)
  if (!m) return null
  if (m[2] === undefined) return { name: m[1]!, host: '' }
  const host = hostName(m[2])
  return host ? { name: m[1]!, host } : null
}

/** The post's id on `server`: the handle's server knows it as `origin`. */
export function postIdOn(server: string, address: { handle: string; statusId: string; origin: string | null }): string {
  const host = handleParts(address.handle)?.host
  return address.origin && host && host === hostName(server) ? address.origin : address.statusId
}

/**
 * Whether a post that `server` gave is by the account the address names: the
 * name and the host, in any case. An `acct` with no host is local to
 * `server`, and so is a bare handle.
 */
export function isAuthor(handle: string, acct: string, server: string): boolean {
  const want = handleParts(handle)
  const got = handleParts(acct)
  const local = hostName(server)
  if (!want || !got || !local) return false
  return want.name.toLowerCase() === got.name.toLowerCase() && (want.host || local) === (got.host || local)
}

type Fields = Record<string, unknown>
const isObject = (v: unknown): v is Fields => !!v && typeof v === 'object' && !Array.isArray(v)
const isList = (v: unknown) => v == null || (Array.isArray(v) && v.every(isObject))

function encodes(id: string): boolean {
  try {
    return encodeURIComponent(id) !== ''
  } catch {
    return false
  }
}

/** Whether an answer from any server has what a card needs to draw it as a post. */
export function isWholePost(v: unknown): v is Status {
  if (!isObject(v) || typeof v.id !== 'string' || !encodes(v.id) || typeof v.createdAt !== 'string') return false
  if (v.content != null && typeof v.content !== 'string') return false
  if (!isObject(v.account) || typeof v.account.acct !== 'string' || !encodes(v.account.acct)) return false
  if (![v.mediaAttachments, v.mentions, v.tags, v.emojis, v.account.emojis].every(isList)) return false
  if (v.poll != null && !(isObject(v.poll) && Array.isArray(v.poll.options) && isList(v.poll.options))) return false
  if (v.card != null && !isObject(v.card)) return false
  if (v.quote != null && !(isObject(v.quote) && (v.quote.quotedStatus == null || isWholePost(v.quote.quotedStatus)))) return false
  return v.reblog == null || isWholePost(v.reblog)
}

/**
 * Whether `server`'s answer is the post an address names: by that account
 * (`isAuthor`), and not a boost, whose card shows another post. An id that
 * another server made can name some other post, so every read by address
 * checks this.
 */
export function isPostBy(handle: string, post: Status, server: string): boolean {
  return post.reblog == null && isAuthor(handle, post.account.acct, server)
}
