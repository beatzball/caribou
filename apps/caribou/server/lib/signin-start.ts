import { buildAuthorizeUrl, generateState as defaultGenerateState } from '@beatzball/caribou-auth'
import { hashNonce, newNonce } from './signin-binding.js'
import { SIGNIN_TIMEOUT_MS, fetchUpstream, normalizeHost, parseJson } from './upstream-fetch.js'
import { APP_TTL_MS, STATE_TTL_MS, appKey, isUsableApp, keptAppKey, stateKey, type OAuthApp, type StateEntry } from './storage.js'

export interface StartSigninDeps {
  storage: {
    getItem<T = unknown>(key: string): Promise<T | null>
    setItem<T = unknown>(key: string, value: T): Promise<void>
    removeItem(key: string): Promise<void>
  }
  registerApp(input: { server: string; redirectUri: string }): Promise<{
    client_id: string; client_secret: string; vapid_key: string;
  }>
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
  if (!isUsableApp(app) || (now - app.registered_at) > APP_TTL_MS) {
    const registered = await deps.registerApp({ server, redirectUri })
    if (!isUsableApp(registered)) throw new Error('register app: no client_id in the answer')
    // The old one can still have tokens; one from before `keptAppKey` is
    // stored only here.
    if (isUsableApp(app)) await deps.storage.setItem(keptAppKey(server, app.client_id), app)
    app = { ...registered, registered_at: now }
    await deps.storage.setItem(keptAppKey(server, app.client_id), app)
    await deps.storage.setItem(appKey(server, origin), app)
  }

  const state = (deps.generateState ?? defaultGenerateState)()
  const nonce = (deps.generateNonce ?? newNonce)()
  const stateEntry: StateEntry = {
    server, origin, createdAt: now, nonceHash: hashNonce(nonce), ...(input.add ? { add: true as const } : {}) }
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
