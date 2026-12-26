// What a visit count can say (README, "Counting visits"). The browser and
// the server both read these lists, and the server refuses anything else, so
// a handle, a post, a tag or a search can never be in a count.

const KINDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^\/$/, 'front'],
  [/^\/(home|local|public|notifications|bookmarks|feeds|search|settings|about|privacy|changelog|blog)$/, '$1'],
  [/^\/settings\/moderation$/, 'settings'],
  [/^\/blog\/[^/]+$/, 'blog'],
  [/^\/lists(?:\/[^/]+)?$/, 'lists'],
  [/^\/tags\/[^/]+$/, 'tag'],
  [/^\/@[^/]+$/, 'profile'],
  [/^\/@[^/]+\/(?:followers|following)$/, 'follows'],
  [/^\/@[^/]+\/[^/]+$/, 'post'],
]

export const PAGE_KINDS: readonly string[] = [
  'front', 'home', 'local', 'public', 'notifications', 'bookmarks', 'feeds', 'search', 'settings', 'about', 'privacy',
  'changelog', 'blog', 'lists', 'tag', 'profile', 'follows', 'post',
]

/** The kind of page at `pathname`, or null for one that is not counted (a sign-in step, an unknown address). */
export function pageKind(pathname: string): string | null {
  for (const [pattern, kind] of KINDS) {
    const match = pattern.exec(pathname)
    if (match) return kind === '$1' ? match[1]! : kind
  }
  return null
}

export const SOURCES: readonly string[] = ['bluesky', 'mastodon', 'search-engine', 'other']

/** Which kind of place `referrer` is. Null for none, and for this site. */
export function sourceOf(referrer: string, ownHost: string): string | null {
  let host: string
  try {
    host = new URL(referrer).hostname
  } catch {
    return null
  }
  if (!host || host === ownHost) return null
  if (/(^|\.)(bsky\.app|bsky\.social)$/.test(host)) return 'bluesky'
  if (/(^|\.)(mastodon|mstdn|joinmastodon)\./.test(host)) return 'mastodon'
  if (/(^|\.)(google|bing|duckduckgo|ecosia|kagi|startpage|qwant)\.[a-z.]+$/.test(host)) return 'search-engine'
  return 'other'
}
