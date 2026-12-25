// What a reader typed in the one sign-in field, and where it leads. Text
// that can mean two things is `unclear`: the page asks, it does not guess.

export type SigninNetwork = 'mastodon' | 'bluesky'

export type SigninTarget =
  | { kind: 'empty' }
  /** Not enough to go on, like `alice`. */
  | { kind: 'incomplete' }
  /** A name that can be a Mastodon server or a Bluesky handle (or, with `url`, a Bluesky server). */
  | { kind: 'unclear'; host: string; url: boolean }
  /** `server` goes to `/api/signin/start`. */
  | { kind: 'mastodon'; server: string }
  /** `account` is a handle, a DID or a server's address, as the Bluesky sign-in takes it. */
  | { kind: 'bluesky'; account: string }

// Loose on purpose: the server has the real rules for a host name.
const HOST = /^[^\s@/\\?#:]+(?:\.[^\s@/\\?#:.]+)+$/
// Copied text can bring marks that nobody sees (bsky.app puts them around a handle).
const UNSEEN = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g

export function readSigninTarget(raw: string): SigninTarget {
  const text = raw.replace(UNSEEN, '').trim()
  if (!text) return { kind: 'empty' }
  if (/^did:(plc|web):\S+$/i.test(text)) return { kind: 'bluesky', account: text }

  const url = /^https?:\/\/(.*)$/i.exec(text)
  const [first = '', ...path] = (url ? url[1]! : text).split('/')
  const name = first.toLowerCase().replace(/\.$/, '')
  if (url && HOST.test(name)) {
    // The address of a profile page names the account.
    if (name === 'bsky.app' && path[0] === 'profile' && path[1]) return readSigninTarget(path[1].startsWith('did:') ? path[1] : `@${path[1]}`)
    if (path[0]?.startsWith('@')) return { kind: 'mastodon', server: name }
    return { kind: 'unclear', host: name, url: true }
  }
  if (path.some(Boolean)) return { kind: 'incomplete' }

  const account = /^@?([^\s@]+)@([^@]+)$/.exec(name)
  if (account) return HOST.test(account[2]!) ? { kind: 'mastodon', server: account[2]! } : { kind: 'incomplete' }
  const handle = name.replace(/^@/, '')
  if (!HOST.test(handle)) return { kind: 'incomplete' }
  // A Mastodon server is never written with an @ before it.
  if (name.startsWith('@') || handle.endsWith('.bsky.social')) return { kind: 'bluesky', account: handle }
  return { kind: 'unclear', host: handle, url: false }
}

/** The reader, or the check, said which network an unclear text is for. */
export function settleTarget(target: SigninTarget, network: SigninNetwork | null): SigninTarget {
  if (target.kind !== 'unclear' || !network) return target
  if (network === 'mastodon') return { kind: 'mastodon', server: target.host }
  return { kind: 'bluesky', account: target.url ? `https://${target.host}` : target.host }
}
