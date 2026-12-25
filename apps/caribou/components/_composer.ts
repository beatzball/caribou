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

let loaded = false

const importDialog = () => import('./caribou-compose-dialog.js')

/**
 * Loads the dialog. False when it could not load. Await it before anything
 * that must not be lost when compose cannot open, like a delete before a
 * redraft; from then on the dialog answers `caribou:compose` at once.
 */
export async function composerReady(load: () => Promise<unknown> = importDialog): Promise<boolean> {
  try {
    await load()
    loaded = true
    return true
  } catch {
    return false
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

export function startComposer(target: Window, load: () => Promise<unknown> = importDialog): void {
  // The first press that waits for the code. A later one is dropped, as the
  // dialog drops one while it is open.
  let waiting = false
  let inBackground = false

  // Nobody asked for a background load, so its failure must not reload the
  // page under the reader (`installPreloadErrorReload`). The next press loads
  // again, and may. Add this listener before that one.
  target.addEventListener('vite:preloadError', (event) => {
    if (inBackground && !waiting) event.stopImmediatePropagation()
  })

  target.addEventListener('caribou:compose', (event) => {
    const user = activeUserKey.peek()
    if (loaded || waiting || !user) return
    const { detail } = event as CustomEvent
    const href = target.location.href
    waiting = true
    void composerReady(load).then((ok) => {
      waiting = false
      // The reader went to another page or account: a dialog now would
      // surprise them.
      if (activeUserKey.peek() !== user || target.location.href !== href) return
      target.dispatchEvent(ok
        ? new CustomEvent('caribou:compose', { detail })
        : new CustomEvent('caribou:toast', {
          detail: { kind: 'error', message: 'Could not open the composer. Check your connection and try again.' },
        }))
    })
  })

  let asked = false
  activeUserKey.subscribe((key) => {
    if (!key || asked) return
    asked = true
    whenIdle(target, () => {
      if (loaded || waiting) return
      inBackground = true
      void composerReady(load).finally(() => { inBackground = false })
    })
  })
}
