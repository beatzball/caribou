// The marks of a sign-out that the reader asked for (#214; README, "Other
// tabs"). A 401 leaves no mark. A mark tells the other tabs to leave too, and
// it keeps a token out when a write of another tab brings its entry back.
import type { UserKey } from '@beatzball/caribou-auth'

export const K_SIGNED_OUT = 'caribou.signedOut'
// The sign-ins of each account that this browser has seen, until its
// sign-out: `<hash of the account>.<mark of the sign-in>`. A tab can stay on
// an older sign-in than the stored one, and a sign-out must end that too.
const K_SEEN = 'caribou.signInsSeen'
const MAX = 200

// Accounts this document showed or listed that were signed out since.
const left = new Set<UserKey>()
let generationOf: (userKey: UserKey) => string | undefined = () => undefined

/** `users.ts` tells how to find this tab's sign-in of an account. */
export function bindGenerations(find: typeof generationOf): void { generationOf = find }

// A sign-in is named by a hash of its generation (cyrb53): an old entry's
// generation is its token, which must not stay behind. No account name.
function markOf(text: string): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

function read(key: string): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? '[]') as unknown
    return Array.isArray(list) ? list.filter((m): m is string => typeof m === 'string') : []
  } catch {
    return []
  }
}

// Storage can be full. No caller stops for that: a sign-out must finish. The
// newest entries alone may still fit.
function write(key: string, list: string[], newest: number): void {
  for (const n of [MAX, newest]) {
    try {
      localStorage.setItem(key, JSON.stringify(list.slice(-n)))
      return
    } catch { /* try fewer, then go on without */ }
  }
}

/** Remembers a sign-in of the account, so its sign-out can end it in every tab. */
export function noteSignIn(userKey: UserKey, generation: string | undefined): void {
  if (!generation) return
  const entry = `${markOf(userKey)}.${markOf(generation)}`
  const seen = read(K_SEEN)
  if (!seen.includes(entry)) write(K_SEEN, [...seen, entry], 1)
}

/** Marks every sign-in of the account that this browser has seen, and these, as signed out by the reader. */
export function markSignedOut(userKey: UserKey, generations: readonly string[]): void {
  const account = `${markOf(userKey)}.`
  const seen = read(K_SEEN)
  const ended = new Set([
    ...seen.filter((s) => s.startsWith(account)).map((s) => s.slice(account.length)),
    ...generations.map(markOf),
  ])
  write(K_SIGNED_OUT, [...read(K_SIGNED_OUT).filter((m) => !ended.has(m)), ...ended], ended.size)
  write(K_SEEN, seen.filter((s) => !s.startsWith(account)), 0)
}

/** Whether the reader signed out of this sign-in, here or in another tab. */
export function isSignedOut(generation: string | undefined): boolean {
  return !!generation && read(K_SIGNED_OUT).includes(markOf(generation))
}

export function noteLeft(userKey: UserKey): void { left.add(userKey) }

/**
 * False once the reader signed out of the account this tab had: an open
 * editor or a late answer must not store its drafts or settings again.
 */
export function mayStoreFor(userKey: UserKey): boolean {
  const generation = generationOf(userKey)
  return generation === undefined ? !left.has(userKey) : !isSignedOut(generation)
}

/** Tests only: forgets which accounts this document let go of. */
export function _testOnlyResetSignedOut(): void { left.clear() }
