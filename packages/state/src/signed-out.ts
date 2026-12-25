// The marks of a sign-out that the reader asked for (#214; README, "Other
// tabs"). A 401 leaves no mark. A mark tells the other tabs to leave too, and
// it keeps a token out when a write of another tab brings its entry back.
import type { UserKey } from '@beatzball/caribou-auth'

export const K_SIGNED_OUT = 'caribou.signedOut'
const MAX = 50

// Accounts this document showed or listed that were signed out since.
const left = new Set<UserKey>()
let generationOf: (userKey: UserKey) => string | undefined = () => undefined

/** `users.ts` tells how to find this tab's sign-in of an account. */
export function bindGenerations(find: typeof generationOf): void { generationOf = find }

// A sign-in is named by a hash of its generation (cyrb53): an old entry's
// generation is its token, which must not stay behind. No account name.
function markOf(generation: string): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < generation.length; i++) {
    const c = generation.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

function read(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(K_SIGNED_OUT) ?? '[]') as unknown
    return Array.isArray(list) ? list.filter((m): m is string => typeof m === 'string') : []
  } catch {
    return []
  }
}

/** Marks these sign-ins as signed out by the reader. */
export function markSignedOut(generations: readonly string[]): void {
  const marks = new Set([...read(), ...generations.map(markOf)])
  localStorage.setItem(K_SIGNED_OUT, JSON.stringify([...marks].slice(-MAX)))
}

/** Whether the reader signed out of this sign-in, here or in another tab. */
export function isSignedOut(generation: string | undefined): boolean {
  return !!generation && read().includes(markOf(generation))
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
