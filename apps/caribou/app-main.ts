// The app itself. `app.ts` loads this file, after it has installed Lit's
// hydration support; see there for why the two are separate files.
//
// Design tokens are inlined server-side via `server/lib/tokens-head.ts`
// so `var(--bg-0)` et al. resolve on first paint (Vite otherwise extracts
// a tokens.css import into a stylesheet the SSR shell never links to).

// Client runtime: router outlet and link custom elements.
import '@beatzball/litro/runtime/LitroOutlet.js'
import '@beatzball/litro/runtime/LitroLink.js'

import {
  activeUserKey, loadActiveAccount, loadFromStorage, startUnreadNotifications,
} from '@beatzball/caribou-state'
import { installSessionExpiredHandler, installUnauthorizedHandler } from './components/_unauthorized.js'
import {
  healInstanceCookie, installRestoreHandler, land, readShellInfo,
} from './components/_switch-account.js'
import { followAccounts } from './components/_other-tabs.js'
import { installPreloadErrorReload, withStaleBuildReload } from './components/_stale-build.js'
import { earlyPresses, holdWhilePressed } from './components/_swap-hold.js'
import { showLoadFailed } from './components/caribou-load-failed.js'
import { startTheme } from './components/_theme.js'
import { startTextSize } from './components/_text-size.js'
import { startAccent } from './components/_accent.js'
import { startNetwork } from './components/_network.js'
import { startChangelogSeen } from './components/_changelog-seen.js'
import { startShortcuts } from './components/_shortcuts.js'
import { installBlueskyDriver, loadsAccountOn } from './components/_bluesky-session.js'
import { startComposer } from './components/_composer.js'
import './components/caribou-update-notice.js'
import { countsVisits, startVisitCount } from './components/_visit-count.js'
import './components/caribou-visit-note.js'
import { startRouteTitles } from './components/_route-titles.js'
import { routes } from './routes.generated.js'

// Hydrate session from localStorage before any component reads it.
if (typeof window !== 'undefined') {
  // The head script hides server-rendered posts from a signed-in reader and
  // set a timer to say so if the app never ran. It runs: from now on each
  // status card shows its post once the reader's filters for it are known
  // (`server/lib/reader-veil-head.ts`).
  clearTimeout((window as unknown as { __caribouReaderVeil?: number }).__caribouReaderVeil)
  // A Bluesky session restores through this driver, which alone loads the
  // atproto chunk. Set before any client is made.
  installBlueskyDriver()
  document.getElementById('caribou-reader-stalled')?.remove()
  loadFromStorage()
  // The head script set the theme before the first paint; this keeps it in
  // step with /settings, an account switch and the system setting.
  startTheme(window, document)
  // The same for the text size, which is per device: /settings and other tabs.
  startTextSize(window, document)
  // And for the accent color, also per device.
  startAccent(window, document)
  // The head script put the active account's network on <html> for the
  // Home icon; this keeps it in step with a switch, sign-in or sign-out.
  startNetwork(document)
  // A session from sign-in has no account yet. Load it in the background,
  // now and whenever the active user changes.
  // Not on the Bluesky callback page, which leaves for /home at once.
  if (loadsAccountOn(location.pathname)) activeUserKey.subscribe(() => { void loadActiveAccount() })
  // A client that gets a 401 fires `caribou:unauthorized` with its session.
  // Land as the next stored account, or on `/` when none is left.
  installUnauthorizedHandler(window, (req) => { void land(req) })
  // A client whose credentials are gone fires `caribou:session-expired`: the
  // session is marked expired and stays, with its drafts and the page.
  installSessionExpiredHandler(window)
  // A sign-out in another tab of the account shown here lands too.
  followAccounts(window, (req) => { void land(req) })
  // A page restored from the back-forward cache forgets its landing and
  // reads the accounts again.
  installRestoreHandler(window)
  // A stale instance cookie (it names another server than the active
  // account's) is pointed at the active account's server, once.
  void healInstanceCookie(readShellInfo(document))
  // Compose: its code loads when a signed-in reader's page is idle, or on
  // the first press. Before installPreloadErrorReload: it hides a failed idle
  // load from that listener, and window runs listeners in the order added.
  startComposer(window)
  // A tab open across a deploy asks for chunks the new build no longer has.
  installPreloadErrorReload(window)
  // The nav rail's unread badge. One poll for the app, not one per rail:
  // every page has its own, and a page swap mounts two.
  startUnreadNotifications()
  // The changelog's unread dot follows the active account.
  startChangelogSeen()
  // Keyboard shortcuts (j/k, f/b/r, g h …), one listener for the tab.
  startShortcuts(window, document)
  // One "Updating…" live region for the whole tab, outside every page.
  document.body.append(document.createElement('caribou-update-notice'))
}

const outlet = document.querySelector('litro-outlet') as (Element & {
  routes: unknown
  /** Ours: the patched router awaits it right before each page swap. */
  beforeSwap?: () => Promise<void>
}) | null
if (outlet) {
  // A page swap waits while the reader presses, or the tap is lost. A press
  // from before the app ran is in the list of the head script
  // (`server/lib/press-head.ts`).
  outlet.beforeSwap = holdWhilePressed(window, earlyPresses())
  startRouteTitles(outlet)
  // Only when the operator counts visits, and with a note that says so.
  startVisitCount(window, document, outlet)
  if (countsVisits()) document.body.append(document.createElement('caribou-visit-note'))
  outlet.routes = withStaleBuildReload(routes, undefined, (retry) => showLoadFailed(outlet, retry))
} else {
  console.warn('[litro] <litro-outlet> not found — router will not start.')
}
