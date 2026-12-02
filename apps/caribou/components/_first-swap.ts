/**
 * Holds the router's first swap while the reader presses (#270).
 *
 * On a full load the router renders its own copy of the page, hidden, beside
 * the server's, then swaps the two. A browser clicks only when the press and
 * the release land on one element. So a press on the server's link and a
 * release on the router's copy of it make no click: the reader taps a link
 * and nothing happens.
 *
 * The router waits for the new page's `updateComplete`, then one frame, then
 * swaps. While a pointer is down, the first page's `updateComplete` also waits
 * until the release and its click are over. A click on a link starts a
 * navigation, which the router lets win over this swap.
 *
 * With no pointer down there is no wait. A pointer that never comes up holds
 * the swap for at most `HOLD_LIMIT_MS`, so the page does not stay on the
 * server render. Only the first swap waits.
 */

/** A press is a tap or a click; longer than this, it is not. */
export const HOLD_LIMIT_MS = 1000

/** The part of Lit's `ReactiveElement` that the router waits on. */
export interface UpdateCompletePrototype {
  getUpdateComplete(): Promise<boolean>
}

/**
 * The pointers that the head script (`server/lib/press-head.ts`) saw go down
 * before the app ran, and not come up yet.
 */
export function earlyPresses(): readonly number[] {
  return (window as unknown as { __caribouPresses?: number[] }).__caribouPresses ?? []
}

/** The router's page for the first route: hidden, in the outlet, not swapped in yet. */
function isFirstIncomingPage(page: Element): boolean {
  const outlet = page.parentElement
  return page.hasAttribute('hidden')
    && outlet?.localName === 'litro-outlet'
    && !outlet.hasAttribute('data-litro-settled')
}

/**
 * Follows the pointers on `target` (the window) and makes the pages built on
 * `pagePrototype` (LitroPage's) hold the first swap while one is down.
 * `early` are the pointers already down when this runs.
 */
export function holdFirstSwapWhilePressed(
  target: EventTarget,
  pagePrototype: UpdateCompletePrototype,
  early: readonly number[] = [],
): void {
  const down = new Set(early)
  // Settles when no pointer is down and the click of the last release has run.
  let pressed: Promise<void> | null = null
  let settle = () => {}
  let afterClick: ReturnType<typeof setTimeout> | undefined

  const press = () => {
    pressed ??= new Promise<void>((resolve) => { settle = resolve })
  }
  const released = () => {
    pressed = null
    settle()
  }
  if (down.size > 0) press()
  // Capture, so a handler that stops the event cannot hide it.
  target.addEventListener('pointerdown', (event) => {
    down.add((event as PointerEvent).pointerId)
    clearTimeout(afterClick)
    press()
  }, { capture: true })
  target.addEventListener('pointerup', (event) => {
    if (!down.delete((event as PointerEvent).pointerId) || down.size > 0) return
    // A mouse click runs in the same task as its pointerup, so a timer runs
    // after it. A touch click comes later, but it goes to whatever is under
    // the finger then, so the swap cannot lose it.
    afterClick = setTimeout(released, 0)
  }, { capture: true })
  target.addEventListener('pointercancel', (event) => {
    // The browser took the touch for a scroll: no click follows.
    if (down.delete((event as PointerEvent).pointerId) && down.size === 0) released()
  }, { capture: true })

  const hold = (): Promise<void> | void => {
    if (!pressed) return
    let limit: ReturnType<typeof setTimeout> | undefined
    return Promise.race([
      pressed,
      new Promise<void>((resolve) => { limit = setTimeout(resolve, HOLD_LIMIT_MS) }),
    ]).finally(() => clearTimeout(limit))
  }

  const base = pagePrototype.getUpdateComplete
  pagePrototype.getUpdateComplete = function (this: Element) {
    const done = base.call(this)
    if (!isFirstIncomingPage(this)) return done
    // Ask after the render: the press can start while the page renders.
    return done.then(async (result) => {
      await hold()
      return result
    })
  }
}
