// Drafts, notes and settings of accounts that are not signed in (#215). A 401 keeps
// them (README, rule 4), so a new sign-in finds them. On a shared device the
// reader may want them gone without that sign-in.
import { isUserKey, type UserKey } from '@beatzball/caribou-auth'
import { draftCount, draftsKey } from './compose.js'
import { pruneDraftFiles } from './draft-files.js'
import { noteCount, notesKey } from './notes.js'
import { prefsKey } from './prefs.js'
import { isSignedInAnywhere } from './users.js'

export interface KeptData {
  userKey: UserKey
  drafts: number
  /** Private notes about Bluesky accounts. */
  notes: number
}

/** The accounts with kept data, by name. Empty when storage is blocked. */
export function keptData(): KeptData[] {
  const found = new Set<UserKey>()
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const userKey = /^caribou\.(?:drafts|notes|prefs)\.(.+)$/.exec(localStorage.key(i) ?? '')?.[1]
      if (userKey && isUserKey(userKey) && !isSignedInAnywhere(userKey as UserKey)) found.add(userKey as UserKey)
    }
  } catch {
    return []
  }
  return [...found].sort().map((userKey) => ({ userKey, drafts: draftCount(userKey), notes: noteCount(userKey) }))
}

/** Deletes an account's kept data. False when it is signed in (again), or storage refused. */
export function deleteKeptData(userKey: UserKey): boolean {
  if (isSignedInAnywhere(userKey)) return false
  try {
    localStorage.removeItem(prefsKey(userKey))
    localStorage.removeItem(draftsKey(userKey))
    localStorage.removeItem(notesKey(userKey))
  } catch {
    return false
  }
  // The images of its drafts go too.
  void pruneDraftFiles()
  return true
}
