import { buildAuthorizeUrl, generateState as defaultGenerateState } from '@beatzball/caribou-auth'
import { hashNonce, newNonce } from './signin-binding.js'
import { PAGE_TIMEOUT_MS, SIGNIN_TIMEOUT_MS, fetchUpstream, normalizeHost, parseJson } from './upstream-fetch.js'
import { STATE_TTL_MS, appKey, isUsableApp, stateKey, type OAuthApp, type StateEntry } from './storage.js'

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * What a server says about a stored registration. `unsupported`: it cannot
 * tell. `no-answer`: nothing is known now.
 */
export type AppCheck = 'known' | 'unknown' | 'unsupported' | 'no-answer'

export interface StartSigninDeps {
  storage: {
    getItem<T = unknown>(key: string): Promise<T | null>
    setItem<T = unknown>(key: string, value: T): Promise<void>
    removeItem(key: string): Promise<void>
  }
  registerApp(input: { server: string; redirectUri: string }): Promise<{
    client_id: string; client_secret: string; vapid_key: string;
  }>
  checkApp(input: { server: string; app: OAuthApp }): Promise<AppCheck>
  generateState?: () => string
  generateNonce?: () => string
  now?: () => number
}

export interface StartSigninInput {
  server: string
  origin: string
  // The reader is signed in and adds another account.
  add?: boolean
}

export interface StartSigninOutput {
  authorizeUrl: string
  // For the starting browser's `caribou.signin` cookie. Only its hash is
  // stored; the callback needs the nonce itself.
  nonce: string
}

/** What the reader typed cannot be the name of a server. */
export class InvalidServer extends Error {
  override name = 'InvalidServer'
}

const SCOPES = 'read write follow push'

// A registration stays as long as its server knows it: Mastodon gives the
// same token to each sign-in through one registration, so every new one
// splits the sign-ins of a reader. No check in the first day; a server that
// answers `unknown` to everything then gets one new registration a day.
async function mustReplace(server: string, app: OAuthApp, now: number, deps: StartSigninDeps): Promise<boolean> {
  const age = now - app.registered_at
  if (age < DAY_MS) return false
  const check = await deps.checkApp({ server, app })
  return check === 'unknown' || (check === 'unsupported' && age > 7 * DAY_MS)
}

export async function startSignin(input: StartSigninInput, deps: StartSigninDeps): Promise<StartSigninOutput> {
  // One spelling (`normalizeHost`): storage keys are case-sensitive on
  // Linux, and `/api/instance` looks the app up by the lower-case name. A
  // pasted address may have a scheme and a slash at the end. Checked before
  // any request or storage key.
  const server = normalizeHost(input.server.trim().replace(/^https?:\/\//i, '').replace(/\/$/, ''))
  if (!server) throw new InvalidServer('startSignin: not a server name')
  const origin = input.origin
  if (!origin) throw new Error('startSignin: origin is required')

  const now = (deps.now ?? Date.now)()
  const redirectUri = `${origin}/api/signin/callback`

  let app = await deps.storage.getItem<OAuthApp>(appKey(server, origin))
  if (!isUsableApp(app) || await mustReplace(server, app, now, deps)) {
    const registered = await deps.registerApp({ server, redirectUri })
    if (!isUsableApp(registered)) throw new Error('register app: no client_id in the answer')
    app = { ...registered, registered_at: now }
    await deps.storage.setItem(appKey(server, origin), app)
  }

  const state = (deps.generateState ?? defaultGenerateState)()
  const nonce = (deps.generateNonce ?? newNonce)()
  const stateEntry: StateEntry = {
    server, origin, createdAt: now, nonceHash: hashNonce(nonce), app, ...(input.add ? { add: true as const } : {}) }
  await deps.storage.setItem(stateKey(state), stateEntry)

  const authorizeUrl = buildAuthorizeUrl({
    server,
    clientId: app.client_id,
    redirectUri,
    scope: SCOPES,
    state,
  })

  void STATE_TTL_MS

  return { authorizeUrl, nonce }
}

/**
 * Asks for a token of the app itself, which only a registration that the
 * server knows can get. Mastodon answers 401 for one it does not know, and
 * gives the same token each time. That token is not used, but while it exists
 * Mastodon 4.2 does not delete the registration as unused.
 */
export async function checkMastodonApp(input: { server: string; app: OAuthApp }): Promise<AppCheck> {
  const { client_id, client_secret } = input.app
  try {
    const { ok, status } = await fetchUpstream(`https://${input.server}/oauth/token`, {
      timeoutMs: PAGE_TIMEOUT_MS,
      form: new URLSearchParams({ grant_type: 'client_credentials', client_id, client_secret, scope: 'read' }),
    })
    if (ok) return 'known'
    if (status === 401) return 'unknown'
    // A 403 can be a block of this server's address.
    return status >= 500 || status === 403 || status === 408 || status === 429 ? 'no-answer' : 'unsupported'
  } catch {
    return 'no-answer'
  }
}

export async function registerMastodonApp(input: { server: string; redirectUri: string }) {
  const url = `https://${input.server}/api/v1/apps`
  const form = new URLSearchParams({
    client_name: 'Caribou',
    redirect_uris: input.redirectUri,
    scopes: SCOPES,
    website: 'https://caribou.quest',
  })
  const res = await fetchUpstream(url, { timeoutMs: SIGNIN_TIMEOUT_MS, form })
  if (!res.ok) throw new Error(`register app failed: ${res.status}`)
  const json = parseJson<{ client_id: string; client_secret: string; vapid_key?: string }>(res.body)
  return {
    client_id: json.client_id,
    client_secret: json.client_secret,
    vapid_key: json.vapid_key ?? '',
  }
}
