import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { createStorage, type Storage } from 'unstorage'
import fsDriver from 'unstorage/drivers/fs'

const base = process.env.STORAGE_DIR ?? './.data'

/**
 * The storage in the folder `base`. The driver's own `getKeys` reads the
 * whole folder, whatever the prefix; every page request with an instance
 * cookie asks for the apps of one server, so this one reads only the folder
 * that the prefix names.
 */
export function openStorage(base: string): Storage {
  const all = fsDriver({ base })
  return createStorage({
    driver: {
      ...all,
      // Without `maxDepth`, unstorage applies a depth itself, to whole keys.
      flags: {},
      async getKeys(prefix) {
        const folder = (prefix ?? '').split(':').filter(Boolean)
        if (folder.includes('..')) throw new Error('refused storage prefix')
        const keys = await fsDriver({ base: join(base, ...folder) }).getKeys('', {})
        return keys.map((key) => [...folder, key].join(':'))
      },
    },
  })
}

let cached: Storage | null = null

export function getStorage() {
  if (!cached) cached = openStorage(base)
  return cached
}

export interface OAuthApp {
  client_id: string
  client_secret: string
  vapid_key: string
  registered_at: number
  // What it was made with. Absent on one from before these fields.
  scopes?: string
  redirect_uri?: string
}

/** Whether a stored or new registration can be used. A server can answer nonsense. */
export function isUsableApp(app: unknown): app is OAuthApp {
  const { client_id, client_secret } = (app ?? {}) as Partial<OAuthApp>
  return [client_id, client_secret].every((s) => typeof s === 'string' && s !== '')
}

export interface StateEntry {
  server: string
  origin: string
  createdAt: number
  // SHA-256 (hex) of the nonce in the starting browser's `caribou.signin`
  // cookie. The callback must bring that cookie (`signin-binding.ts`).
  nonceHash: string
  // Set when a signed-in reader adds another account (`/?add`). An error
  // then goes back to the add form, not the plain landing.
  add?: true
  // The registration this sign-in uses: the stored one can be replaced before
  // the reader comes back. Absent on a state from before this field.
  app?: OAuthApp
}

export const STATE_TTL_MS = 10 * 60 * 1000

export function appKey(server: string, origin: string)   { return `apps:${server}:${origin}` }
export function keptAppsOf(server: string)              { return `kept-apps:${server}:` }
/**
 * Where a registration that issued a token stays, also after a newer one took
 * its place under `appKey`: a Mastodon token has no end date, and only the
 * registration that issued it can revoke it. Not under `apps:`, which says
 * which servers the instance cookie may name. The id comes from another
 * server, so the key holds its hash.
 */
export function keptAppKey(server: string, clientId: string) {
  return `${keptAppsOf(server)}${createHash('sha256').update(clientId).digest('hex')}`
}
export function stateKey(value: string)                  { return `state:${value}` }

/** How many registrations to keep for one server. */
export const MAX_KEPT_APPS = 5

export type AppStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'getKeys'>

/** The kept registrations of a server, newest first. */
export async function readKeptApps(storage: Pick<AppStorage, 'getItem' | 'getKeys'>, server: string): Promise<OAuthApp[]> {
  const keys = await storage.getKeys(keptAppsOf(server))
  return (await Promise.all(keys.map((key) => storage.getItem<OAuthApp>(key))))
    .filter(isUsableApp).sort((a, b) => (Number(b.registered_at) || 0) - (Number(a.registered_at) || 0))
}

/** Keeps a registration that issued a token. Past the limit the oldest others go. */
export async function keepApp(storage: AppStorage, server: string, app: OAuthApp): Promise<void> {
  const own = keptAppKey(server, app.client_id)
  if (isUsableApp(await storage.getItem(own))) return
  await storage.setItem(own, app)
  const others = (await readKeptApps(storage, server)).filter((a) => a.client_id !== app.client_id)
  const stay = new Set([own, ...others.slice(0, MAX_KEPT_APPS - 1).map((a) => keptAppKey(server, a.client_id))])
  for (const key of await storage.getKeys(keptAppsOf(server))) {
    if (!stay.has(key)) await storage.removeItem(key)
  }
}

/**
 * Removes the state of every sign-in that is too old to finish. The age is
 * that of the file: a state is written once, and a file is not opened here,
 * so one that is being written is never taken for a broken one.
 */
export async function removeExpiredStates(storage: Storage): Promise<void> {
  for (const key of await storage.getKeys('state:')) {
    const { mtime } = await storage.getMeta(key, { nativeOnly: true })
    if (mtime && Date.now() - mtime.getTime() > STATE_TTL_MS) await storage.removeItem(key)
  }
}
