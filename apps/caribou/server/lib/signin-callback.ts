import { toUserKey } from '@beatzball/caribou-auth'
import { nonceMatches } from './signin-binding.js'
import type { CompletedSession } from './signin-complete-page.js'
import { describeError } from './page-error.js'
import { SIGNIN_TIMEOUT_MS, fetchUpstream, parseJson } from './upstream-fetch.js'
import { STATE_TTL_MS, appKey, isUsableApp, keepApp, stateKey, type OAuthApp, type StateEntry } from './storage.js'

export interface CompleteSigninDeps {
  storage: {
    getItem<T = unknown>(key: string): Promise<T | null>
    setItem<T = unknown>(key: string, value: T): Promise<void>
    removeItem(key: string): Promise<void>
    getKeys(prefix?: string): Promise<string[]>
  }
  exchangeCode(input: {
    server: string; code: string; clientId: string; clientSecret: string; redirectUri: string;
  }): Promise<string>
  verifyCredentials(input: { server: string; token: string }): Promise<{
    id: string; username: string; acct: string; [k: string]: unknown;
  }>
  now?: () => number
}

export type CompleteSigninResult =
  // The route answers with the completion page (`signin-complete-page.ts`).
  // The session never goes into a URL.
  | { kind: 'ok';    session: CompletedSession; server: string }
  | { kind: 'error'; location: string }

export interface CompleteSigninInput {
  code?: string
  state?: string
  error?: string
  // From the browser's `caribou.signin` cookie (`signin-binding.ts`).
  nonce?: string
}

export async function completeSignin(input: CompleteSigninInput, deps: CompleteSigninDeps): Promise<CompleteSigninResult> {
  // The state entry is read (and used up) first, also for an error: it says
  // whether the reader was adding an account. Mastodon sends `state` back
  // with a denial too.
  const stored = input.state ? await deps.storage.getItem<StateEntry>(stateKey(input.state)) : null
  if (input.state) await deps.storage.removeItem(stateKey(input.state))
  // The state counts only in the browser that started the sign-in (its
  // `caribou.signin` cookie). Otherwise a stranger could start a sign-in to
  // their own account and hand the callback URL to this reader, whose
  // browser would store and activate the stranger's account. A state that
  // fails this check is still used up, and no token exchange runs.
  const stateData = stored && nonceMatches(input.nonce, stored.nonceHash) ? stored : null
  // An add keeps the reader on the add form, signed in as before (also on a
  // mismatch: the stored entry asked for it, and the target is a fixed path).
  const fail = (code: string) => ({
    kind: 'error' as const, location: `/?${stored?.add ? 'add&' : ''}error=${code}`,
  })

  if (input.error) return fail('denied')
  // No sign-in cookie at all: most often a browser that blocks cookies, or a
  // sign-in that the user's server finished in another browser. Its own code
  // tells the reader what to do; it tells a stranger nothing new.
  if (!input.nonce) return fail('no_cookie')
  if (!input.code || !stateData) return fail('state_mismatch')

  const now = (deps.now ?? Date.now)()
  if ((now - stateData.createdAt) > STATE_TTL_MS) return fail('state_mismatch')

  const { server, origin } = stateData
  const app = isUsableApp(stateData.app) ? stateData.app : await deps.storage.getItem<OAuthApp>(appKey(server, origin))
  if (!app) return fail(`exchange_failed&instance=${encodeURIComponent(server)}`)

  let token: string
  try {
    token = await deps.exchangeCode({
      server,
      code: input.code,
      clientId: app.client_id,
      clientSecret: app.client_secret,
      redirectUri: `${origin}/api/signin/callback`,
    })
  } catch (err) {
    console.warn(`[caribou] sign-in: no token from ${server}: ${describeError(err)}`)
    return fail(`exchange_failed&instance=${encodeURIComponent(server)}`)
  }

  // For a later "Sign out on all devices". The sign-in goes on without it.
  try {
    await keepApp(deps.storage, server, app)
  } catch (err) {
    console.warn(`[caribou] sign-in: could not keep the registration of ${server}: ${describeError(err)}`)
  }

  let account: Awaited<ReturnType<CompleteSigninDeps['verifyCredentials']>>
  try {
    account = await deps.verifyCredentials({ server, token })
  } catch (err) {
    console.warn(`[caribou] sign-in: no account from ${server}: ${describeError(err)}`)
    return fail('verify_failed')
  }

  const userKey = toUserKey(account.username, server)
  return { kind: 'ok', session: { token, server, userKey, vapidKey: app.vapid_key, clientId: app.client_id }, server }
}

export async function exchangeCodeForToken(input: {
  server: string; code: string; clientId: string; clientSecret: string; redirectUri: string;
}): Promise<string> {
  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: input.clientId,
    client_secret: input.clientSecret,
    redirect_uri: input.redirectUri,
    code: input.code,
    scope: 'read write follow push',
  })
  const res = await fetchUpstream(`https://${input.server}/oauth/token`, { timeoutMs: SIGNIN_TIMEOUT_MS, form })
  if (!res.ok) throw new Error(`oauth/token ${res.status}`)
  return parseJson<{ access_token: string }>(res.body).access_token
}

export async function verifyCredentialsFetch(input: { server: string; token: string }) {
  const res = await fetchUpstream(`https://${input.server}/api/v1/accounts/verify_credentials`, {
    timeoutMs: SIGNIN_TIMEOUT_MS, token: input.token,
  })
  if (!res.ok) throw new Error(`verify_credentials ${res.status}`)
  return parseJson<{ id: string; username: string; acct: string; [k: string]: unknown }>(res.body)
}
