import { html, type TemplateResult } from 'lit'
import { activeUser, activeUserKey, signInsOf, signOutOf, type MastodonSession } from '@beatzball/caribou-state'
import type { UserKey } from '@beatzball/caribou-auth'
import { claimSignOut, land } from './_switch-account.js'
import { revoking } from './_unauthorized.js'

// "Sign out on all devices" (#365), the browser's part. The server's part and
// what each outcome means are in `server/lib/signout-all.ts`. `changed`: the
// account has a sign-in that the reader did not confirm; it stays.
export type SignoutAllResult = 'done' | 'refused' | 'failed' | 'changed'

// The server allows 10 s for each of its two requests.
const TIMEOUT_MS = 25_000
const K_NOTICE = 'caribou.signedOutAll'

/** What a finished sign-out says: the account (`@name@server`) and its server. */
export interface SignedOutAll { name: string; server: string }

/** The page of a Mastodon server that lists the apps of an account: the same address in every version. */
export function authorizedApps(server: string): TemplateResult {
  return html`<a href=${`https://${server}/oauth/authorized_applications`} target="_blank" rel="noopener noreferrer">Authorized apps on ${server}</a>`
}

// Never "on all devices": a browser that signed in at another time can have
// its own token, which this one did not end.
export function signedOutAllText({ name, server }: SignedOutAll): TemplateResult {
  return html`<span>Signed out of ${name} here and in the browsers that share this sign-in.
    Another browser can still be signed in. To end every sign-in, revoke each “Caribou” in ${authorizedApps(server)}.</span>`
}

async function revoke({ server, token, clientId }: MastodonSession): Promise<SignoutAllResult> {
  try {
    const res = await fetch('/api/signout-all', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ server, token, clientId }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) return 'failed'
    const { outcome } = await res.json() as { outcome?: unknown }
    return outcome === 'done' || outcome === 'refused' ? outcome : 'failed'
  } catch {
    return 'failed'
  }
}

// Leaves the page when the account was the active one, like a normal sign-out.
function signOutLocally(userKey: UserKey, tokens: string[], notice?: SignedOutAll): boolean {
  const from = activeUser.value?.server ?? null
  const was = signOutOf(userKey, tokens)
  if (was === 'active') {
    // Only where the next page shows it: the start page, or /settings again.
    if (notice && (activeUserKey.value === null || location.pathname === '/settings')) {
      try { sessionStorage.setItem(K_NOTICE, JSON.stringify(notice)) } catch { /* the sign-out still counts */ }
    }
    claimSignOut()
    void land({ from })
  }
  return was !== 'stale'
}

/** Signs out of the account in this browser only; its token stays valid. */
export function signOutHere(userKey: UserKey): void {
  signOutLocally(userKey, tokensOf(userKey))
}

/** The tokens of the account's sign-ins now: what a question asks about. */
export function tokensOf(userKey: UserKey): string[] {
  return signInsOf(userKey).map((s) => s.token)
}

/** Whether the account has a sign-in that is not one of `tokens`. */
export function hasOtherSignIn(userKey: UserKey, tokens: readonly string[]): boolean {
  return tokensOf(userKey).some((t) => !tokens.includes(t))
}

/**
 * Ends the account's sign-ins that the reader confirmed (`tokens`) at its
 * server first. Only when the server
 * confirmed that, signs out here; in every other case the account stays
 * signed in. `said` is said on the page that comes next.
 */
export async function signOutEverywhere(
  userKey: UserKey, tokens: readonly string[], said: SignedOutAll,
): Promise<SignoutAllResult> {
  notice = null
  if (hasOtherSignIn(userKey, tokens)) return 'changed'
  const signIns = signInsOf(userKey)
  if (signIns.length === 0 || revoking.has(userKey)) return 'failed'
  revoking.add(userKey)
  try {
    for (const signIn of signIns) {
      const result = await revoke(signIn)
      if (result !== 'done') return result
    }
    // A new sign-in came meanwhile, with another token: it stays.
    return signOutLocally(userKey, signIns.map((s) => s.token), said) ? 'done' : 'changed'
  } finally {
    revoking.delete(userKey)
  }
}

let notice: SignedOutAll | null | undefined

/**
 * What the last page left to say, or null. Read once per document, because a
 * page load can mount the element that shows it twice (`_error-code.ts`).
 * Gone with the first move to another page, or the next sign-out.
 */
export function signedOutAllNotice(): SignedOutAll | null {
  if (notice !== undefined) return notice
  notice = null
  try {
    const stored = sessionStorage.getItem(K_NOTICE)
    sessionStorage.removeItem(K_NOTICE)
    notice = JSON.parse(stored ?? 'null') as SignedOutAll | null
  } catch { /* storage is blocked */ }
  // The router sends popstate for a link too.
  if (notice) window.addEventListener('popstate', () => { notice = null }, { once: true })
  return notice
}

/** Tests only. */
export function _testOnlyResetNotice(): void { notice = undefined }
