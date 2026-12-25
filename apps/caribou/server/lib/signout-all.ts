import { describeError } from './page-error.js'
import { appKey, keptAppKey, type OAuthApp } from './storage.js'
import { SIGNIN_TIMEOUT_MS, fetchUpstream, normalizeHost } from './upstream-fetch.js'

// "Sign out on all devices" (#365): ends a Mastodon token at the server that
// issued it. The rules are in apps/caribou/README.md, "Sign out on all
// devices". The token and the client secret go into no log, error or answer.

/**
 * - `done`: the server refuses the token now.
 * - `refused`: the server will not end it for us, so a retry does not help.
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
  storage: { getItem<T = unknown>(key: string): Promise<T | null> }
}

// The registration that issued the token. With no id, the current one is the
// best guess. An id that is not stored gets no guess: the server would refuse.
async function findApp({ server, clientId }: SignoutAllInput, origin: string, { storage }: Deps): Promise<OAuthApp | null> {
  const current = await storage.getItem<OAuthApp>(appKey(server, origin))
  if (!clientId || current?.client_id === clientId) return current
  return storage.getItem<OAuthApp>(keptAppKey(server, clientId))
}

export async function signoutAll(input: SignoutAllInput, origin: string, deps: Deps): Promise<SignoutAllOutcome> {
  const { server, token } = input
  const app = await findApp(input, origin, deps)
  if (!app) return 'refused'
  try {
    const revoked = await fetchUpstream(`https://${server}/oauth/revoke`, {
      timeoutMs: SIGNIN_TIMEOUT_MS,
      form: new URLSearchParams({ client_id: app.client_id, client_secret: app.client_secret, token }),
    })
    if (!revoked.ok) {
      console.warn(`[caribou] sign-out on all devices: ${server} answered ${revoked.status}`)
      return revoked.status >= 500 || revoked.status === 408 || revoked.status === 429 ? 'failed' : 'refused'
    }
    // A server also answers 200 for a token it does not know. Only a 401 for
    // the token itself shows that it is dead.
    const check = await fetchUpstream(`https://${server}/api/v1/accounts/verify_credentials`, {
      timeoutMs: SIGNIN_TIMEOUT_MS, token,
    })
    if (check.status === 401) return 'done'
    console.warn(`[caribou] sign-out on all devices: ${server} answered ${check.status} for the token after the revoke`)
    return check.ok ? 'refused' : 'failed'
  } catch (err) {
    console.warn(`[caribou] sign-out on all devices: no answer from ${server}: ${describeError(err)}`)
    return 'failed'
  }
}
