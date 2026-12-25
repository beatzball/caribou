import { randomUUID } from 'node:crypto'
import { buildAuthorizeUrl, generateState as defaultGenerateState } from '@beatzball/caribou-auth'
import { hashNonce, newNonce } from './signin-binding.js'
import { PAGE_TIMEOUT_MS, SIGNIN_TIMEOUT_MS, fetchUpstream, normalizeHost, parseJson } from './upstream-fetch.js'
import { describeError } from './page-error.js'
import { STATE_TTL_MS, appKey, isUsableApp, keepApp, stateKey, type OAuthApp, type StateEntry } from './storage.js'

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
    getKeys(prefix?: string): Promise<string[]>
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
// `replace-keep`: its tokens can still live, and only it can end them.
async function judge(
  server: string, redirectUri: string, app: OAuthApp, now: number, deps: StartSigninDeps,
): Promise<'use' | 'replace' | 'replace-keep'> {
  // The server refuses a sign-in that asks for something else than the
  // registration was made with, and the check would not see it.
  if ((app.scopes ?? SCOPES) !== SCOPES || (app.redirect_uri ?? redirectUri) !== redirectUri) return 'replace-keep'
  // A date that cannot be right counts as old.
  const at: unknown = app.registered_at
  const age = typeof at === 'number' && at <= now ? now - at : Infinity
  if (age < DAY_MS) return 'use'
  const check = await deps.checkApp({ server, app })
  if (check === 'unknown') return 'replace'
  return check === 'unsupported' && age > 7 * DAY_MS ? 'replace-keep' : 'use'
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
  const verdict = isUsableApp(app) ? await judge(server, redirectUri, app, now, deps) : 'replace'
  if (!app || verdict !== 'use') {
    const registered = await deps.registerApp({ server, redirectUri })
    if (!isUsableApp(registered)) throw new Error('register app: no client_id or client_secret in the answer')
    if (app && verdict === 'replace-keep') {
      try {
        await keepApp(deps.storage, server, app)
      } catch (err) {
        console.warn(`[caribou] sign-in: could not keep the registration of ${server}: ${describeError(err)}`)
      }
    }
    app = { ...registered, registered_at: now, scopes: SCOPES, redirect_uri: redirectUri }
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

// Asks for a token of the app itself. `no-answer`: nothing is known.
async function askAppToken(server: string, client_id: string, client_secret: string) {
  try {
    const { ok, status, body } = await fetchUpstream(`https://${server}/oauth/token`, {
      timeoutMs: PAGE_TIMEOUT_MS,
      errorBody: true,
      form: new URLSearchParams({ grant_type: 'client_credentials', client_id, client_secret, scope: 'read' }),
    })
    if (ok) return 'ok'
    // A 403 can be a block of this server's address.
    if (status >= 500 || status === 403 || status === 408 || status === 429) return 'no-answer'
    return status === 401 && isInvalidClient(body) ? 'invalid-client' : 'refused'
  } catch {
    return 'no-answer'
  }
}

function isInvalidClient(body: string): boolean {
  try {
    return parseJson<{ error?: unknown } | null>(body)?.error === 'invalid_client'
  } catch {
    return false
  }
}

/**
 * Whether the server knows the registration: only then can the app get a
 * token of its own. Mastodon answers 401 `invalid_client` for one it does not
 * know. Some servers (Sharkey, Takahe) give a token to everyone, so a yes
 * counts only when a made-up registration gets a no. Mastodon gives the app
 * the same token each time; it is not used, but while it exists Mastodon 4.2
 * does not delete the registration as unused.
 */
export async function checkMastodonApp({ server, app }: { server: string; app: OAuthApp }): Promise<AppCheck> {
  const [own, madeUp] = await Promise.all([
    askAppToken(server, app.client_id, app.client_secret),
    askAppToken(server, `caribou-check-${randomUUID()}`, randomUUID()),
  ])
  if (own === 'invalid-client') return 'unknown'
  if (own === 'refused') return 'unsupported'
  if (own === 'no-answer' || madeUp === 'no-answer') return 'no-answer'
  return madeUp === 'ok' ? 'unsupported' : 'known'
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
