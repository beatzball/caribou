// The reader's private notes about other accounts (README, "Private notes").
// Mastodon has them: the account's server keeps them. Bluesky has none, so
// they stay in this browser, in `caribou.notes.<userKey>` as { id: text }.
// A note goes nowhere else, and never into a log or a toast.
import type { UserKey } from '@beatzball/caribou-auth'
import { mayStoreFor } from './signed-out.js'

export function notesKey(userKey: UserKey): string {
  return `caribou.notes.${userKey}`
}

function readNotes(userKey: UserKey): Map<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(notesKey(userKey)) ?? 'null') as unknown
    if (!v || typeof v !== 'object' || Array.isArray(v)) return new Map()
    return new Map(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1] !== ''))
  } catch {
    return new Map()
  }
}

/** This browser's note about an account, or ''. */
export function localNote(userKey: UserKey, accountId: string): string {
  return readNotes(userKey).get(accountId) ?? ''
}

/** Keeps a note in this browser; '' removes it. False when storage refused, or after a sign-out. */
export function saveLocalNote(userKey: UserKey, accountId: string, text: string): boolean {
  if (!mayStoreFor(userKey)) return false
  // Read again: another tab may have saved a note since.
  const notes = readNotes(userKey)
  if (text) notes.set(accountId, text)
  else notes.delete(accountId)
  try {
    if (notes.size === 0) localStorage.removeItem(notesKey(userKey))
    else localStorage.setItem(notesKey(userKey), JSON.stringify(Object.fromEntries(notes)))
    return true
  } catch {
    return false
  }
}

export function noteCount(userKey: UserKey): number {
  return readNotes(userKey).size
}
