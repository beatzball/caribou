import { activeUserKey } from '@beatzball/caribou-state'

/**
 * Loads `<caribou-compose-dialog>` on first use (#370).
 *
 * The app shell prints the tag on every page, but only a signed-in reader can
 * post, and the dialog's code is large. So the tag stays an unknown element
 * until this module loads the code: when the reader first asks for compose, or
 * before that, when a signed-in reader's page is idle.
 *
 * A `caribou:compose` that comes before the code is there is kept, and sent
 * again once the dialog can hear it.
 */

type Load = () => Promise<unknown>

const importDialog: Load = () => import('./caribou-compose-dialog.js')

let loaded = false
// Loads that somebody waits for.
let foreground = 0

/**
 * Loads the dialog. False when it could not load. Await it before anything
 * that must not be lost when compose cannot open, like a delete before a
 * redraft; from then on the dialog answers `caribou:compose` at once.
 */
export async function composerReady(load: Load = importDialog): Promise<boolean> {
  foreground++
  try {
    await load()
    loaded = true
    return true
  } catch {
    return false
  } finally {
    foreground--
  }
}

function whenIdle(target: Window, run: () => void): void {
  const idle = () => {
    // Safari has no requestIdleCallback.
    if ('requestIdleCallback' in target) target.requestIdleCallback(run, { timeout: 5000 })
    else setTimeout(run, 1000)
  }
  if (target.document.readyState === 'complete') idle()
  else target.addEventListener('load', idle, { once: true })
}

export function startComposer(target: Window, load: Load = importDialog): void {
  loadOnPress(target, load)
  loadWhenIdle(target, load)
}

function loadOnPress(target: Window, load: Load): void {
  // The newest press that waits for the code. A move to another page or
  // account drops it: a dialog there would surprise the reader.
  let press: { detail: unknown; href: string } | null = null
  let loading = false
  const drop = () => { press = null }
  // The router's own moves send popstate too.
  target.addEventListener('popstate', drop)
  activeUserKey.subscribe(drop)

  target.addEventListener('caribou:compose', (event) => {
    if (loaded || !activeUserKey.peek()) return
    press = { detail: (event as CustomEvent).detail, href: target.location.href }
    if (loading) return
    loading = true
    void composerReady(load).then((ok) => {
      loading = false
      const newest = press
      press = null
      if (!newest || newest.href !== target.location.href) return
      target.dispatchEvent(ok
        ? new CustomEvent('caribou:compose', { detail: newest.detail })
        : new CustomEvent('caribou:toast', {
          detail: { kind: 'error', message: 'Could not open the composer. Check your connection and try again.' },
        }))
    })
  })
}

function loadWhenIdle(target: Window, load: Load): void {
  let running = false
  // What the background load failed with.
  let failure: unknown

  // Nobody asked for a background load, so its failure must not reload the
  // page under the reader (`installPreloadErrorReload`; add this listener
  // before that one). The event does not say which import failed, but the
  // import then rejects with the event's own error. So hold each event for a
  // task, and send on one that is not ours.
  const checked = new WeakSet<Event>()
  target.addEventListener('vite:preloadError', (event) => {
    if (!running || foreground > 0 || checked.has(event)) return
    event.stopImmediatePropagation()
    const { payload } = event as Event & { payload?: unknown }
    setTimeout(() => {
      if (payload === failure) return
      const again = Object.assign(new Event('vite:preloadError', { cancelable: true }), { payload })
      checked.add(again)
      target.dispatchEvent(again)
    }, 0)
  })

  let scheduled = false
  activeUserKey.subscribe((key) => {
    if (!key || scheduled || loaded) return
    scheduled = true
    whenIdle(target, () => {
      scheduled = false
      // The reader may have signed out since.
      if (loaded || running || foreground > 0 || !activeUserKey.peek()) return
      running = true
      load().then(() => { loaded = true }, (err: unknown) => { failure = err }).finally(() => { running = false })
    })
  })
}
