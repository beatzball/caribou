/**
 * Recovers a tab that stayed open across a deploy.
 *
 * The page's code names its chunks by hash, and a new image has only its own
 * hashes. So the first navigation to a page whose chunk this tab has not
 * loaded yet asks for a file that is gone: the import rejects, the router
 * stops, and the tap does nothing. The server HTML is always current, so a
 * full load of the same URL brings the tab onto the new build.
 *
 * Two places see the failure: Vite's `vite:preloadError` event, for any
 * dynamic import, and the route action, which the router awaits and never
 * catches. Both call `reloadOnce`.
 *
 * Neither may act while the page is leaving. WebKit and Firefox fail a
 * dynamic import that is still loading when the page navigates away, and a
 * load then cancels the reader's own navigation: they land back on the page
 * they left.
 */

const KEY = 'caribou.stale-reload'

// How many tried (build, URL) pairs to remember. Only the latest matter: a
// loop repeats one pair, which then is always among them.
const MAX_TRIED = 20

// Set once a load has started. Both handlers can see the same failure (the
// preload helper fires its event, then rethrows into the route action), and
// only the first one may act.
let reloading = false

// Set on `beforeunload` (`installPreloadErrorReload` listens). Caribou never
// cancels it, but a leave can still not happen: a link that downloads a
// file, Stop, a prompt from another script. So the page is live again on
// `pageshow` (back from the back-forward cache) and on the reader's next
// `pointerdown` or `keydown`. Not when a route action starts: the app's
// first route can start after `beforeunload`, while the page really leaves.
// Set again on `pagehide`: on a slow link the old page stays live for a
// while after `beforeunload`, and a tap or a key there (even Shift) clears
// the flag. `pagehide` comes only when the page really goes, so it cannot
// stick after a leave that did not happen. It helps only where an engine
// drops an import after `pagehide`; no real engine has been seen to (#322).
let leaving = false

export interface StaleBuildEnv {
  assign: (href: string) => void
  /** The build this document runs, from the entry's `?v=`. */
  version: () => string
  online: () => boolean
  /** Whether the server answers now. Asks the network, not the browser's flag. */
  answers: () => Promise<boolean>
}

const ANSWER_LIMIT_MS = 5000

async function serverAnswers(): Promise<boolean> {
  const limit = new AbortController()
  const timer = setTimeout(() => limit.abort(), ANSWER_LIMIT_MS)
  try {
    return (await fetch('/api/health', { cache: 'no-store', signal: limit.signal })).ok
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

const browserEnv: StaleBuildEnv = {
  assign: (href) => location.assign(href),
  version: documentBuildVersion,
  online: () => navigator.onLine !== false,
  answers: serverAnswers,
}

/**
 * The `?v=` that Litro puts on the entry script this page loaded, or `''`
 * where the entry has none (dev).
 */
export function documentBuildVersion(): string {
  const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/_litro/app.js"]')
  if (!entry) return ''
  return new URL(entry.src, location.href).searchParams.get('v') ?? ''
}

/**
 * Whether `err` says a module could not be fetched, rather than that one
 * loaded and threw. Each engine words it its own way, always as a TypeError:
 * Chromium "Failed to fetch dynamically imported module", Firefox "error
 * loading dynamically imported module", WebKit "Importing a module script
 * failed". `tests/e2e/stale-build.spec.ts` checks all three against a real 404.
 */
export function isModuleLoadError(err: unknown): boolean {
  return err instanceof TypeError
    && /dynamically imported module|importing a module script failed/i.test(err.message)
}

/**
 * Loads `href` from the server, once for each pair of (the build this page
 * runs, `href`). The full load runs the build the server has now, so it has
 * a different version: if the chunk is missing there too, that pair is tried
 * once more and then never again, however long each load takes. A later
 * deploy is a new version and may try again. Returns whether a load is under
 * way.
 */
export function reloadOnce(href: string, env: StaleBuildEnv = browserEnv): boolean {
  if (reloading) return true
  // Offline, the full load would only swap the page for the browser's error
  // page. Leave the reader where they are.
  if (!env.online()) return false
  const pair = `${env.version()} ${href}`
  try {
    const tried: string[] = JSON.parse(sessionStorage.getItem(KEY) ?? '[]')
    if (tried.includes(pair)) return false
    sessionStorage.setItem(KEY, JSON.stringify([...tried, pair].slice(-MAX_TRIED)))
  } catch {
    // Without sessionStorage there is no guard against a loop, so do not load.
    return false
  }
  reloading = true
  env.assign(href)
  return true
}

/** For tests: forget that a load has started, or that the page is leaving. */
export function resetStaleBuildReload(): void {
  reloading = false
  leaving = false
}

interface RouteWithAction {
  action?: () => Promise<void> | void
}

/**
 * Wraps each route's action so a failed import loads the target URL from the
 * server. The router has already pushed the new URL when the action runs, so
 * `location.href` is the page the reader asked for. A module that loaded and
 * threw is a bug in this build, not a stale tab, so its error goes on to the
 * router as before.
 *
 * When a load would not help (offline, or this build's chunk stays missing),
 * `failed` tells the reader and returns true. The router then waits; a move to
 * another page overtakes the wait. `failed` gets the function for its Retry:
 * that asks the server, and loads the page when it answers. The reader asked,
 * so neither `navigator.onLine` (some systems get it wrong) nor an earlier
 * try stops it. Without `failed`, or when it returns false, the error goes on
 * to the router.
 */
export function withStaleBuildReload<R extends RouteWithAction>(
  routes: R[], env: StaleBuildEnv = browserEnv, failed?: (retry: () => Promise<boolean>) => boolean,
): R[] {
  return routes.map((route) => {
    const action = route.action
    if (!action) return route
    return {
      ...route,
      action: async () => {
        const { pathname } = location
        try {
          await action()
        } catch (err) {
          if (!isModuleLoadError(err)) throw err
          // The reader went on to another page while this one loaded. The
          // router has dropped this move; its failure is not theirs to see.
          if (location.pathname !== pathname) return new Promise<never>(() => {})
          // The browser dropped the import because the page is leaving: the
          // reader's own navigation is under way. Keep the router waiting,
          // as below; a load now would cancel that navigation.
          if (leaving) return new Promise<never>(() => {})
          // The unload drops the console in some browsers; say why first.
          console.error('[caribou] a page chunk failed to load; loading the page from the server', err)
          // The page is going away. Keep the router waiting rather than let
          // it mount an element whose class never loaded.
          if (reloadOnce(location.href, env)) return new Promise<never>(() => {})
          const retry = async () => {
            if (!await env.answers()) return false
            if (location.pathname === pathname) {
              reloading = true
              env.assign(location.href)
            }
            return true
          }
          if (failed?.(retry)) return new Promise<never>(() => {})
          throw err
        }
      },
    }
  })
}

const quietLoads = new Set<Promise<void>>()
const quietFailures = new WeakSet<Error>()

/**
 * Runs a dynamic import that a page can do without, like a picture. When it
 * fails, nothing happens: the page is not loaded again under the reader.
 */
export async function loadQuietly(load: () => Promise<unknown>): Promise<void> {
  const done = load().then(() => {}, (err: unknown) => {
    if (err instanceof Error) quietFailures.add(err)
  })
  quietLoads.add(done)
  await done
  quietLoads.delete(done)
}

/**
 * Reloads on Vite's `vite:preloadError` when a module failed to load. Not
 * while the page is leaving (the Bluesky chunk on a Bluesky page, or the
 * page chunk of a full load the reader leaves at once). It also tells the
 * route actions of `withStaleBuildReload` when the page is leaving.
 */
export function installPreloadErrorReload(target: EventTarget, env?: StaleBuildEnv): void {
  const live = () => { leaving = false }
  const leave = () => { leaving = true }
  target.addEventListener('beforeunload', leave)
  target.addEventListener('pagehide', leave)
  target.addEventListener('pageshow', live)
  // Capture, so a handler that stops the event cannot hide it.
  target.addEventListener('pointerdown', live, { capture: true })
  target.addEventListener('keydown', live, { capture: true })
  target.addEventListener('vite:preloadError', (event) => {
    const err = (event as Event & { payload?: unknown }).payload
    if (!isModuleLoadError(err)) return
    const act = () => {
      if (leaving || quietFailures.has(err as Error)) return
      console.error('[caribou] a chunk failed to load; loading the page from the server', err)
      reloadOnce(location.href, env)
    }
    // The event does not say which import failed, but that import then
    // rejects with the same error. So wait for the quiet ones that are out.
    if (quietLoads.size > 0) void Promise.all(quietLoads).then(act)
    else act()
  })
}
