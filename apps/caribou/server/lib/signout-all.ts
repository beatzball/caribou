import { MAX_KEPT_APPS, appKey, isUsableApp, keptAppKey, readKeptApps, type OAuthApp } from './storage.js'
import { SIGNIN_TIMEOUT_MS, fetchUpstream, normalizeHost } from './upstream-fetch.js'

// "Sign out on all devices" (#365): ends a Mastodon token at the server that
// issued it. The rules are in apps/caribou/README.md, "Sign out on all
// devices". The token and the client secret go into no log, error or answer.

/**
 * - `done`: the server refuses the token now.
 * - `refused`: it cannot end this way (the server said no, or the registration
 *   is not stored), so a retry does not help.
 * - `failed`: no usable answer; a retry can work.
 */
export type SignoutAllOutcome = 'done' | 'refused' | 'failed'

export interface SignoutAllInput {
  server: string
  token: string
  /** The registration that issued the token; missing on an older sign-in. */
  clientId?: string
}

/** The request body when it is a possible sign-in, else null. */
export function readSignoutAll(body: unknown): SignoutAllInput | null {
  const { server, token, clientId } = (body ?? {}) as Record<string, unknown>
  const host = typeof server === 'string' ? normalizeHost(server) : null
  // Visible ASCII only: the token goes into a header.
  if (!host || typeof token !== 'string' || !/^[\x21-\x7e]{1,2048}$/.test(token)) return null
  if (clientId === undefined) return { server: host, token }
  return typeof clientId === 'string' && clientId ? { server: host, token, clientId } : null
}

interface Deps {
  storage: {
    getItem<T = unknown>(key: string): Promise<T | null>
    getKeys(prefix?: string): Promise<string[]>
  }
}

// The reason of a failed request in fixed words: an error's message can quote
// what was sent.
function reason(err: unknown): string {
  const { name, code } = (err ?? {}) as { name?: unknown; code?: unknown }
  return [name, code].filter((s) => typeof s === 'string' && /^\w{1,40}$/.test(s)).join(' ') || 'unknown error'
}

// The registrations of this server that can have issued the token: the one the
// sign-in names, or for an older sign-in the current one and then the kept
// ones, newest first. A name that is not stored gets no guess.
async function findApps({ server, clientId }: SignoutAllInput, origin: string, { storage }: Deps): Promise<OAuthApp[]> {
  const current = await storage.getItem<OAuthApp>(appKey(server, origin))
  if (clientId) {
    const app = current?.client_id === clientId ? current : await storage.getItem<OAuthApp>(keptAppKey(server, clientId))
    return isUsableApp(app) ? [app] : []
  }
  const kept = await readKeptApps(storage, server)
  const byId = new Map([current, ...kept].filter(isUsableApp).map((app) => [app.client_id, app]))
  // The kept ones have a limit (`keepApp`), but it only acts at a sign-in.
  return [...byId.values()].slice(0, MAX_KEPT_APPS + 1)
}

// Revokes with the first registration that the server accepts for the token.
// All tries share the time of one request.
async function revoke({ server, token }: SignoutAllInput, apps: OAuthApp[]): Promise<SignoutAllOutcome> {
  const end = Date.now() + SIGNIN_TIMEOUT_MS
  for (const app of apps) {
    const { ok, status } = await fetchUpstream(`https://${server}/oauth/revoke`, {
      timeoutMs: Math.max(1, end - Date.now()),
      form: new URLSearchParams({ client_id: app.client_id, client_secret: app.client_secret, token }),
    })
    if (ok) return 'done'
    console.warn(`[caribou] sign-out on all devices: ${server} answered ${status}`)
    if (status >= 500 || status === 408 || status === 429) return 'failed'
  }
  return 'refused'
}

export async function signoutAll(input: SignoutAllInput, origin: string, deps: Deps): Promise<SignoutAllOutcome> {
  const { server, token } = input
  const apps = await findApps(input, origin, deps)
  try {
    const revoked = await revoke(input, apps)
    if (revoked !== 'done') return revoked
    // A server also answers 200 for a token it does not know. Only a 401 for
    // the token itself shows that it is dead.
    const check = await fetchUpstream(`https://${server}/api/v1/accounts/verify_credentials`, {
      timeoutMs: SIGNIN_TIMEOUT_MS, token,
    })
    if (check.status === 401) return 'done'
    console.warn(`[caribou] sign-out on all devices: ${server} answered ${check.status} for the token after the revoke`)
    return check.ok ? 'refused' : 'failed'
  } catch (err) {
    console.warn(`[caribou] sign-out on all devices: no answer from ${server}: ${reason(err)}`)
    return 'failed'
  }
}
