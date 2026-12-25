/**
 * Holds the router's page swap while the reader presses (#270, #330, #333).
 *
 * The router renders the next page, hidden, beside the one on screen, then
 * swaps the two. A browser clicks only when the press and the release land on
 * one element. So a press on a link of the old page and a release after the
 * swap make no click: the reader taps a link and nothing happens. The first
 * swap of a full load does this too: it puts the router's copy of the page in
 * place of the server's.
 *
 * The router asks the outlet's `beforeSwap` right before each swap (the patch
 * on `@beatzball/litro-router`). While a pointer or the Space key is down,
 * that waits until the release and its click are over. A click on a link starts
 * a navigation, which the router lets win over this swap.
 *
 * With nothing down there is no wait. A press holds a swap for at most
 * `HOLD_LIMIT_MS` from its start, so a release that never comes cannot keep
 * the reader on the old page.
 */

/** A press is a tap or a click; longer than this, it is not. */
export const HOLD_LIMIT_MS = 1000

/**
 * The click of a mouse or a key runs in the task of its release. The click of
 * a touch comes a little later, and goes to whatever is under the finger then:
 * after a swap, a link of the new page. So a touch waits for its click, at
 * most this long.
 */
export const TOUCH_CLICK_MS = 100

/** A `<button>` clicks on the release of Space. Enter clicks on the press. */
const SPACE = 'Space'

type Press = number | typeof SPACE

/**
 * The presses that the head script (`server/lib/press-head.ts`) saw start
 * before the app ran, and not end yet.
 */
export function earlyPresses(): readonly Press[] {
  return (window as unknown as { __caribouPresses?: Press[] }).__caribouPresses ?? []
}

/**
 * Follows the presses on `target` (the window). The returned function waits
 * while one is down; make it the outlet's `beforeSwap`. `early` are the
 * presses already down when this runs.
 */
export function holdWhilePressed(target: EventTarget, early: readonly Press[] = []): () => Promise<void> {
  // Each press that is down, and when it started.
  const down = new Map<Press, number>(early.map((id) => [id, Date.now()]))
  // Set from the last release until its click has run.
  let afterClick: ReturnType<typeof setTimeout> | undefined
  // Wakes the swaps that wait, to look again at what is down.
  const waiting = new Set<() => void>()
  const changed = () => {
    for (const wake of waiting) wake()
    waiting.clear()
  }

  const start = (id: Press) => {
    clearTimeout(afterClick)
    afterClick = undefined
    down.set(id, Date.now())
    changed()
  }
  const endAfter = (ms: number) => {
    clearTimeout(afterClick)
    afterClick = setTimeout(() => {
      afterClick = undefined
      changed()
    }, ms)
  }
  const end = (id: Press, ms: number) => {
    if (down.delete(id)) endAfter(ms)
  }

  // Capture, so a handler that stops the event cannot hide it.
  const on = (type: string, listener: (event: Event) => void) =>
    target.addEventListener(type, listener, { capture: true })
  on('pointerdown', (event) => start((event as PointerEvent).pointerId))
  on('pointerup', (event) => {
    const { pointerId, pointerType } = event as PointerEvent
    end(pointerId, pointerType === 'touch' ? TOUCH_CLICK_MS : 0)
  })
  // The browser took the touch for a scroll: no click follows.
  on('pointercancel', (event) => {
    if (down.delete((event as PointerEvent).pointerId)) changed()
  })
  on('click', () => { if (afterClick !== undefined) endAfter(0) })
  on('keydown', (event) => {
    const { code, repeat } = event as KeyboardEvent
    if (code === SPACE && !repeat) start(SPACE)
  })
  on('keyup', (event) => { if ((event as KeyboardEvent).code === SPACE) end(SPACE, 0) })

  /** How long the presses that are down may still hold a swap. */
  const left = (): number => {
    let most = 0
    for (const [id, since] of down) {
      const ms = since + HOLD_LIMIT_MS - Date.now()
      if (ms > 0) most = Math.max(most, ms)
      // Its release never came, or it is no tap.
      else down.delete(id)
    }
    return most
  }

  return async () => {
    const limit = Date.now() + HOLD_LIMIT_MS
    while (Date.now() < limit) {
      const ms = Math.min(left(), limit - Date.now())
      if (ms <= 0 && afterClick === undefined) return
      let timer: ReturnType<typeof setTimeout> | undefined
      await new Promise<void>((resolve) => {
        waiting.add(resolve)
        if (ms > 0) timer = setTimeout(resolve, ms)
      })
      clearTimeout(timer)
    }
  }
}
