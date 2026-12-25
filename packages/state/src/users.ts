import { batch, computed, signal } from '@preact/signals-core'
import { isUserKey, type UserKey } from '@beatzball/caribou-auth'
import {
  createCaribouClient,
  type CaribouClient, type SessionSource,
  type Account,
} from '@beatzball/caribou-mastodon-client'
import { notesKey } from './notes.js'
import { prefsKey } from './prefs.js'
import { bindGenerations, isSignedOut, markSignedOut, noteLeft, noteSignIn } from './signed-out.js'
import { pruneDraftFiles } from './draft-files.js'
import { blueskyDriver, deferredBlueskyClient, isBlueskySession } from './bluesky-session.js'

// Every change of the stored accounts reads storage first and changes one
// entry (`changeStored`), so a write here keeps what another tab wrote.
//
// The rules for `generation` and `expired`, and for what a failure may do to
// a session, are in this package's README ("Session rules"). The numbers in
// the comments below name them.
interface SessionBase {
  userKey: UserKey
  // A random id made at each sign-in (rule 1). It names the sign-in, not the
  // token; every failure event carries it (rule 2).
  generation: string
  // Null until it is loaded: sign-in stores the session before the app has
  // the account (`server/lib/signin-complete-page.ts`). `loadActiveAccount`
  // fills it in. Code that needs the user's handle uses `userName()`.
  account: Account | null
  createdAt: number
  // Set when the network says the credentials are gone (rule 3). The session
  // stays, with its prefs and drafts. Only a new sign-in clears it.
  expired?: true
}

export interface MastodonSession extends SessionBase {
  // Absent on Mastodon entries, also on those stored before Bluesky.
  network?: 'mastodon'
  server: string
  token: string
  vapidKey: string
  // The id of the app registration that issued the token; only that one can
  // revoke it. Absent on sign-ins from before it was stored.
  clientId?: string
}

/** A Bluesky sign-in (rules 8 to 12). The SDK keeps its tokens in IndexedDB under the DID. */
export interface BlueskySession extends SessionBase {
  network: 'bluesky'
  did: string
  // For display; refreshed from `getProfile`.
  handle: string
  // From the DID document; it can change.
  pds: string
  // A Bluesky session has none of these. They are here so code that reads
  // them from any session gets `undefined` and not a type error.
  server?: undefined
  token?: undefined
  vapidKey?: undefined
}

export type UserSession = MastodonSession | BlueskySession

type New<S extends SessionBase> = Omit<S, 'generation' | 'expired'> & { generation?: string }

/** A session as a sign-in hands it over: its `generation` is made if absent. */
export type NewUserSession = New<MastodonSession> | New<BlueskySession>

/** A new sign-in id: 128 random bits as hex. */
export function newGeneration(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export const users = signal<Map<UserKey, UserSession>>(new Map())
export const activeUserKey = signal<UserKey | null>(null)
bindGenerations((userKey) => users.peek().get(userKey)?.generation)

export const activeUser = computed<UserSession | null>(() => {
  const key = activeUserKey.value
  return key ? users.value.get(key) ?? null : null
})

/**
 * Detail of `caribou:unauthorized` (a Mastodon 401, rule 4) and of
 * `caribou:session-expired` (credentials gone, rule 3): the sign-in of the
 * client that saw it.
 */
export interface SessionFailureDetail {
  userKey: UserKey
  generation: string
}
export type UnauthorizedDetail = SessionFailureDetail
export type SessionExpiredDetail = SessionFailureDetail

// The detail names the client's own session, not the active one: a request
// started before a switch or a re-sign-in can fail after it.
function emit(type: string, detail: SessionFailureDetail): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<SessionFailureDetail>(type, { detail }))
  }
}

/** What a client sends when the network says its credentials are gone (rule 3). */
export function emitSessionExpired(detail: SessionExpiredDetail): void {
  emit('caribou:session-expired', detail)
}

export const activeClient = computed<CaribouClient | null>(() => {
  const user = activeUser.value
  if (!user) return null
  if (isBlueskySession(user)) {
    // Rule 8: made at once; it restores the OAuth session on first use.
    return deferredBlueskyClient(user, () => {
      emit('caribou:session-expired', { userKey: user.userKey, generation: user.generation })
    })
  }
  const source: SessionSource = {
    // No token once the reader signed out, also when that was in another tab.
    get: () => isSignedOut(user.generation) ? null : { userKey: user.userKey, server: user.server, token: user.token },
    onUnauthorized: () => { emit('caribou:unauthorized', { userKey: user.userKey, generation: user.generation }) },
  }
  return createCaribouClient(user.userKey, source)
})

/** A sign-in (rule 1): it replaces any entry under the key, without `expired`. */
export function addUserSession(session: NewUserSession): void {
  const { expired: _, ...rest } = session as NewUserSession & { expired?: true }
  const entry: UserSession = { ...rest, generation: session.generation ?? newGeneration() }
  batch(() => {
    activeUserKey.value = session.userKey
    changeStored(session.userKey, (stored) => { stored.set(session.userKey, entry) })
  })
  writeActive()
}

/** The user's own handle on their server, with or without the account. */
export function userName(user: Pick<UserSession, 'userKey' | 'account'> & { network?: string; handle?: string }): string {
  if (user.network === 'bluesky') return user.account?.acct || user.handle || user.userKey.slice(0, user.userKey.lastIndexOf('@'))
  return user.account?.acct ?? user.userKey.slice(0, user.userKey.lastIndexOf('@'))
}

/**
 * Whether `account`, as the user's own server returns it, is the user. Without
 * the stored account it compares handles: a local account's `acct` is its
 * bare username.
 */
export function isOwnAccount(
  user: Pick<UserSession, 'userKey' | 'account'>, account: Pick<Account, 'id' | 'acct'>,
): boolean {
  return user.account ? user.account.id === account.id : account.acct === userName(user)
}

/**
 * Loads the active user's account when the session has none yet, and stores
 * it. A failure leaves `account` null; every reader copes with that.
 */
export async function loadActiveAccount(): Promise<void> {
  const user = activeUser.value
  const client = activeClient.value
  // Rule 7: a Bluesky account loads on every page load, for its handle.
  const bluesky = !!user && isBlueskySession(user)
  if (!user || !client || (user.account && !bluesky)) return
  let account: Account
  try {
    account = await client.verifyCredentials()
  } catch {
    return
  }
  // Store it only on the sign-in that asked (rule 7): after a sign-out and a
  // new sign-in under the same key, the entry has a new generation.
  const current = users.value.get(user.userKey)
  if (!current || (current.account && !bluesky) || current.generation !== user.generation) return
  const withAccount = (s: UserSession): UserSession =>
    isBlueskySession(s) ? { ...s, account, handle: account.acct } : { ...s, account }
  users.value = new Map(users.value).set(user.userKey, withAccount(current))
  // The same holds for the stored entry: one that another tab removed or
  // replaced stays as storage has it.
  const stored = readStoredUsers()
  const entry = stored?.get(user.userKey)
  if (!stored || entry?.generation !== user.generation) return
  writeStored(stored.set(user.userKey, withAccount(entry)))
}

// Signs out of `key` (rule 6): its entry, prefs and drafts go, in storage
// too, and the account after it becomes active when it was. The marks are
// written last: another tab that sees one finds the rest done.
function signOut(key: UserKey): void {
  const stored = readStoredUsers()
  const generations = [users.value.get(key), stored?.get(key)].flatMap((s) => s ? [s.generation] : [])
  const nextKey = nextAccountKey([...users.value.keys()].filter((k) => k === key || !stored || stored.has(k)), key)
  batch(() => {
    if (activeUserKey.value === key) activeUserKey.value = nextKey
    changeStored(key, (map) => { map.delete(key) })
  })
  // Another account can be active here while storage names this one.
  if (activeUserKey.value === nextKey) writeActive()
  else if (readStoredActive() === key) writeActive(nextKey)
  dropLocalData(key)
  noteLeft(key)
  markSignedOut(key, generations)
}

function dropLocalData(key: UserKey): void {
  localStorage.removeItem(prefsKey(key))
  localStorage.removeItem(`caribou.drafts.${key}`)
  localStorage.removeItem(notesKey(key))
  // The account's redraft image bytes go with its drafts.
  void pruneDraftFiles()
}

/**
 * Signs out of a Bluesky account (rule 12): revokes at the PDS, then drops
 * the entry, its prefs and drafts while it still has `generation`. When it
 * was active, the next account becomes active, as `signOutActive` picks it.
 * Returns the active session after it, or null.
 */
export async function signOutBluesky(userKey: UserKey, generation: string): Promise<UserSession | null> {
  const entry = users.value.get(userKey)
  const d = blueskyDriver()
  if (entry && isBlueskySession(entry) && entry.generation === generation && d) {
    // Rule 12: the driver answers once the stored tokens are deleted; it
    // bounds the server revoke itself. When the local delete failed, the
    // tokens may still be stored: the account stays, not shown signed out.
    try {
      await d.signOut(entry.did)
    } catch (err) {
      console.warn('[caribou] Bluesky sign-out could not delete the stored session', err)
      return activeUser.value
    }
  }
  const current = users.value.get(userKey)
  if (current?.generation === generation) signOut(userKey)
  return activeUser.value
}

/**
 * Rule 11: a sign-in for an account that is already stored kept its new
 * session after a mismatch. The entry gets a new `generation` and no
 * `expired`, as a sign-in gives it (rule 1); the active account stays.
 * Returns false, and changes nothing, when there is no such entry.
 */
export function renewSession(userKey: UserKey): boolean {
  let renewed = false
  changeStored(userKey, (stored) => {
    const current = stored.get(userKey)
    if (!current) return
    const { expired: _, ...rest } = current
    stored.set(userKey, { ...rest, generation: newGeneration() } as UserSession)
    renewed = true
  })
  return renewed
}

/**
 * Makes `userKey` the active account and saves it. This is the state part of
 * a switch only: the app then sets the instance cookie and reloads the page
 * (`apps/caribou/components/_switch-account.ts`), so nothing here resets the
 * stores. Returns false, and changes nothing, when there is no such session.
 *
 * A live switch (no reload) can be built on this later: `ownerGeneration()`
 * already changes with the active key, so keep-alive caches and in-flight
 * results drop themselves.
 */
export function switchAccount(userKey: UserKey): boolean {
  const stored = readStoredUsers()
  // Another tab may have signed out of it.
  if (!(stored ?? users.value).has(userKey)) return false
  batch(() => {
    activeUserKey.value = userKey
    if (stored) adoptStored(stored, userKey)
  })
  writeActive()
  return true
}

/**
 * The account that follows `removed` in `keys` (the list before removal):
 * the next one, or the first one when `removed` was the last. Null when no
 * other account is in the list.
 */
export function nextAccountKey(keys: readonly UserKey[], removed: UserKey): UserKey | null {
  const at = keys.indexOf(removed)
  const rest = keys.filter((k) => k !== removed)
  if (rest.length === 0) return null
  return rest[at < 0 ? 0 : at % rest.length]!
}

/**
 * Signs out of the active account only. The account after it in the list
 * becomes active, or the first one when it was the last; with no account left
 * nothing is active. Returns the new active session, or null.
 */
export function signOutActive(): UserSession | null {
  const key = activeUserKey.value
  if (!key) return null
  signOut(key)
  return activeUser.value
}

/**
 * The Mastodon sign-ins of an account, one per token: the one this tab has
 * and the stored one, which can be newer.
 */
export function signInsOf(userKey: UserKey): MastodonSession[] {
  const byToken = new Map<string, MastodonSession>()
  for (const s of [users.value.get(userKey), readStoredUsers()?.get(userKey)]) {
    if (s && !isBlueskySession(s) && !byToken.has(s.token)) byToken.set(s.token, s)
  }
  return [...byToken.values()]
}

/**
 * Signs out of one account, active or not, as `signOutActive` does (rule 6).
 * `tokens` are the ones the caller means: when a sign-in with another token
 * came since, nothing changes and the answer is `'stale'`.
 */
export function signOutOf(userKey: UserKey, tokens: readonly string[]): 'active' | 'inactive' | 'stale' {
  if (signInsOf(userKey).some((s) => !tokens.includes(s.token))) return 'stale'
  const wasActive = activeUserKey.value === userKey
  signOut(userKey)
  return wasActive ? 'active' : 'inactive'
}

/**
 * A Mastodon 401 (rule 4). Removes the session `userKey` only while the
 * stored entry, and this tab's, have `generation` (rule 2): a 401 from an
 * earlier sign-in, here or in another tab, must not remove a later one. Its
 * prefs and drafts stay, for the next sign-in. When another tab's 401 already
 * removed the stored entry, this tab still lets go of the account it shows.
 * Returns whether the removed session was the active one here, or `'stale'`
 * when nothing was removed.
 */
export function removeSession(userKey: UserKey, generation: string): 'active' | 'inactive' | 'stale' {
  const wasActive = activeUserKey.value === userKey
  const stored = storedFor(userKey, generation)
  if (!stored || (!stored.has(userKey) && !wasActive)) return 'stale'
  if (stored.delete(userKey)) writeStored(stored)
  if (readStoredActive() === userKey) writeActive(null)
  batch(() => {
    if (wasActive) activeUserKey.value = null
    adoptStored(stored)
  })
  return wasActive ? 'active' : 'inactive'
}

/**
 * Credentials gone (rule 3). Marks the session `userKey` expired only while
 * the stored entry, and this tab's, have `generation` (rule 2). The session,
 * its prefs, its drafts and the active account all stay. Returns `'stale'`
 * when nothing matched.
 */
export function markExpired(userKey: UserKey, generation: string): 'marked' | 'stale' {
  const stored = storedFor(userKey, generation)
  const entry = stored?.get(userKey)
  if (!stored || !entry) return 'stale'
  if (!entry.expired) writeStored(stored.set(userKey, { ...entry, expired: true }))
  adoptStored(stored, userKey)
  return 'marked'
}

// Rule 2: the stored accounts, read fresh, for a failure of this tab's
// sign-in `generation`; null (stale) when this tab or storage has another
// one, or the reader signed out of it. The entry can be missing: another tab
// got the same failure. After a new sign-in in another tab, this tab takes
// that one, so its next request works.
function storedFor(userKey: UserKey, generation: string): Map<UserKey, UserSession> | null {
  if (users.value.get(userKey)?.generation !== generation || isSignedOut(generation)) return null
  const stored = readStoredUsers()
  const entry = stored?.get(userKey)
  if (!stored || !entry || entry.generation === generation) return stored
  adoptStored(stored, userKey)
  return null
}

/**
 * Takes over what other tabs stored (README, "Other tabs"). The account
 * shown here stays as it is, unless the reader signed out of it in another
 * tab: then this tab lets go of it too, the next account becomes active, and
 * the answer is `'signed-out'`; the app must leave the page.
 */
export function followOtherTabs(): 'signed-out' | 'same' {
  const key = activeUserKey.peek()
  const mine = key ? users.peek().get(key) : undefined
  const stored = readStoredUsers()
  if (!key || !mine || !isSignedOut(mine.generation)) {
    if (stored) adoptStored(stored)
    return 'same'
  }
  const now = stored ?? new Map<UserKey, UserSession>()
  // A draft saved here right before the mark came. A new sign-in keeps its own.
  if (!now.has(key)) dropLocalData(key)
  const storedActive = readStoredActive()
  batch(() => {
    activeUserKey.value = storedActive && now.has(storedActive) ? storedActive
      : nextAccountKey([...users.value.keys()].filter((k) => k === key || now.has(k)), key)
    adoptStored(now, key)
  })
  if (activeUserKey.value !== storedActive) writeActive()
  return 'signed-out'
}

/** Whether the account is signed in, in this tab or in storage. */
export function isSignedInAnywhere(userKey: UserKey): boolean {
  // Unreadable storage: nobody can tell, so say yes.
  return users.value.has(userKey) || (readStoredUsers()?.has(userKey) ?? true)
}

// The one way to change stored accounts: read them, change one entry, write
// them, and take them over here. The read and the write are in one task, but
// not one step for other tabs; the marks of `signed-out.ts` make sure that a
// lost write cannot bring a token back.
function changeStored(userKey: UserKey, change: (stored: Map<UserKey, UserSession>) => void): void {
  const stored = readStoredUsers() ?? new Map(users.value)
  noteSignIn(userKey, stored.get(userKey)?.generation)
  change(stored)
  noteSignIn(userKey, stored.get(userKey)?.generation)
  writeStored(stored)
  adoptStored(stored, userKey)
}

function writeStored(map: Map<UserKey, UserSession>): void {
  localStorage.setItem(K_USERS, JSON.stringify(Array.from(map.entries())))
}

// This tab's accounts become the stored ones. An entry that did not change
// keeps its object, so the active client is not made again for nothing. The
// account shown here keeps its entry whatever another tab did to it, so
// nothing changes under the reader; only `changed`, the entry this tab
// itself acts on, is taken as stored.
function adoptStored(stored: Map<UserKey, UserSession>, changed?: UserKey): void {
  const before = users.value
  const active = activeUserKey.value
  const next = new Map<UserKey, UserSession>()
  for (const [k, v] of stored) {
    const had = before.get(k)
    const keep = had && ((k === active && k !== changed) || JSON.stringify(had) === JSON.stringify(v))
    next.set(k, keep ? had : v)
  }
  const mine = active && active !== changed ? before.get(active) : undefined
  if (mine && !next.has(active!)) next.set(active!, mine)
  for (const [k, v] of before) if (!next.has(k) && isSignedOut(v.generation)) noteLeft(k)
  const same = next.size === before.size && [...next].every(([k, v]) => before.get(k) === v)
  if (!same) users.value = next
}

const K_USERS = 'caribou.users'
const K_ACTIVE = 'caribou.activeUserKey'

/** Tests only: stores accounts that a test put straight into the signals. */
export function _testOnlySaveAccounts(): void {
  writeStored(users.value)
  writeActive()
}

function writeActive(key: UserKey | null = activeUserKey.value): void {
  localStorage.setItem(K_ACTIVE, JSON.stringify(key))
}

/**
 * The stored accounts, as `loadFromStorage` reads them. An empty map when
 * nothing is stored; null when the stored value cannot be read. An entry the
 * reader signed out of, which a late write brought back, is removed at once.
 */
function readStoredUsers(): Map<UserKey, UserSession> | null {
  try {
    const raw = localStorage.getItem(K_USERS)
    if (!raw) return new Map()
    const entries = JSON.parse(raw) as unknown
    if (!Array.isArray(entries)) return null
    const map = new Map<UserKey, UserSession>()
    // Older entries can lack `userKey` or `generation`; a failure event needs
    // both to find its session again. Take the key from the map key and the
    // generation from the token: a new sign-in has a new token.
    // A damaged entry is skipped, so it does not take the others with it. The
    // head scripts of the app skip the same ones (#340).
    let back = false
    for (const entry of entries as unknown[]) {
      if (!Array.isArray(entry)) continue
      const [k, v] = entry as [UserKey, UserSession | null | undefined]
      if (!isUserKey(k) || !v || typeof v !== 'object') continue
      const generation = typeof v.generation === 'string' && v.generation !== ''
        ? v.generation
        : typeof v.token === 'string' && v.token !== '' ? v.token : newGeneration()
      if (isSignedOut(generation)) back = true
      else map.set(k, { ...v, userKey: v.userKey ?? k, generation })
    }
    if (back) writeStored(map)
    return map
  } catch {
    return null
  }
}

function readStoredActive(): UserKey | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(K_ACTIVE) ?? 'null') as unknown
    return typeof parsed === 'string' && isUserKey(parsed) ? parsed as UserKey : null
  } catch {
    return null
  }
}

export function loadFromStorage(): void {
  try {
    const rawUsers = localStorage.getItem(K_USERS)
    const rawActive = localStorage.getItem(K_ACTIVE)
    if (rawUsers) {
      const map = readStoredUsers()
      if (!map) throw new Error('unreadable caribou.users')
      for (const [k, v] of map) noteSignIn(k, v.generation)
      users.value = map
    }
    if (rawActive) {
      const parsed = JSON.parse(rawActive) as unknown
      if (typeof parsed === 'string' && isUserKey(parsed) && users.value.has(parsed as UserKey)) {
        activeUserKey.value = parsed as UserKey
      } else {
        activeUserKey.value = null
      }
    }
  } catch {
    users.value = new Map()
    activeUserKey.value = null
  }
}
