import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LitroRouter } from '@beatzball/litro-router'
import { HOLD_LIMIT_MS, TOUCH_CLICK_MS, earlyPresses, holdWhilePressed } from '../_swap-hold.js'
import { PRESS_SCRIPT } from '../../server/lib/press-head.js'

type PointerType = 'pointerdown' | 'pointerup' | 'pointercancel'
function pointer(target: EventTarget, type: PointerType, pointerId = 1, pointerType = 'mouse') {
  target.dispatchEvent(Object.assign(new Event(type), { pointerId, pointerType }))
}
function key(target: EventTarget, type: 'keydown' | 'keyup', code = 'Space', repeat = false) {
  target.dispatchEvent(Object.assign(new Event(type), { code, repeat }))
}

describe('a page swap waits while the reader presses', () => {
  let target: EventTarget
  beforeEach(() => { vi.useFakeTimers(); target = new EventTarget() })
  afterEach(() => { vi.useRealTimers() })

  // Whether a wait has ended, once the queued microtasks have run.
  function watch(promise: Promise<void>) {
    let done = false
    void promise.then(() => { done = true })
    return async () => {
      for (let i = 0; i < 10; i++) await Promise.resolve()
      return done
    }
  }

  it('does not wait with nothing down', async () => {
    const hold = holdWhilePressed(target)
    expect(await watch(hold())()).toBe(true)
    // Nor after a tap that is over.
    pointer(target, 'pointerdown')
    pointer(target, 'pointerup')
    await vi.advanceTimersByTimeAsync(0)
    expect(await watch(hold())()).toBe(true)
  })

  it('waits for the release, and for the click that follows it', async () => {
    const hold = holdWhilePressed(target)
    pointer(target, 'pointerdown')
    const done = watch(hold())
    expect(await done()).toBe(false)
    pointer(target, 'pointerup')
    expect(await done()).toBe(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(await done()).toBe(true)
  })

  it('waits for the later click of a touch, but not for one that does not come', async () => {
    const hold = holdWhilePressed(target)
    pointer(target, 'pointerdown', 1, 'touch')
    const clicked = watch(hold())
    pointer(target, 'pointerup', 1, 'touch')
    await vi.advanceTimersByTimeAsync(TOUCH_CLICK_MS - 1)
    expect(await clicked()).toBe(false)
    target.dispatchEvent(new Event('click'))
    expect(await clicked()).toBe(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(await clicked()).toBe(true)

    pointer(target, 'pointerdown', 2, 'touch')
    pointer(target, 'pointerup', 2, 'touch')
    const never = watch(hold())
    await vi.advanceTimersByTimeAsync(TOUCH_CLICK_MS)
    expect(await never()).toBe(true)
  })

  it('a cancelled pointer makes no click, so it does not wait for one', async () => {
    const done = watch(holdWhilePressed(target, [1])())
    pointer(target, 'pointercancel')
    expect(await done()).toBe(true)
  })

  it('waits until every press is over, also one that starts before the first click has run', async () => {
    const hold = holdWhilePressed(target)
    pointer(target, 'pointerdown', 1)
    const done = watch(hold())
    pointer(target, 'pointerup', 1)
    pointer(target, 'pointerdown', 2)
    pointer(target, 'pointerdown', 3)
    await vi.advanceTimersByTimeAsync(0)
    pointer(target, 'pointerup', 2)
    await vi.advanceTimersByTimeAsync(0)
    expect(await done()).toBe(false)
    pointer(target, 'pointerup', 3)
    await vi.advanceTimersByTimeAsync(0)
    expect(await done()).toBe(true)
  })

  it('waits for Space, not for other keys, and a repeat does not extend it', async () => {
    const hold = holdWhilePressed(target)
    key(target, 'keydown', 'Enter')
    expect(await watch(hold())()).toBe(true)
    key(target, 'keydown')
    const done = watch(hold())
    expect(await done()).toBe(false)
    key(target, 'keyup')
    await vi.advanceTimersByTimeAsync(0)
    expect(await done()).toBe(true)

    key(target, 'keydown')
    await vi.advanceTimersByTimeAsync(HOLD_LIMIT_MS)
    key(target, 'keydown', 'Space', true)
    expect(await watch(hold())()).toBe(true)
  })

  it('a press holds a swap for the time limit from its start, and never a later one', async () => {
    const hold = holdWhilePressed(target)
    pointer(target, 'pointerdown')
    await vi.advanceTimersByTimeAsync(400)
    const done = watch(hold())
    await vi.advanceTimersByTimeAsync(HOLD_LIMIT_MS - 401)
    expect(await done()).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await done()).toBe(true)
    expect(await watch(hold())()).toBe(true)
  })

  it('press after press holds one swap only for the time limit', async () => {
    const hold = holdWhilePressed(target)
    pointer(target, 'pointerdown', 0)
    const done = watch(hold())
    for (let id = 1; id < 5; id++) {
      await vi.advanceTimersByTimeAsync(HOLD_LIMIT_MS / 5)
      pointer(target, 'pointerdown', id)
    }
    expect(await done()).toBe(false)
    await vi.advanceTimersByTimeAsync(HOLD_LIMIT_MS / 5)
    expect(await done()).toBe(true)
  })

  it('a press from before the app ran holds it; a release never seen as a press changes nothing', async () => {
    const done = watch(holdWhilePressed(target, [7])())
    pointer(target, 'pointerup', 9)
    await vi.advanceTimersByTimeAsync(0)
    expect(await done()).toBe(false)
    pointer(target, 'pointerup', 7)
    await vi.advanceTimersByTimeAsync(0)
    expect(await done()).toBe(true)
  })
})

describe('the router asks before each swap', () => {
  // Fails without the patch on @beatzball/litro-router.
  it('a press in the last frame before the swap holds it (#333)', async () => {
    const target = new EventTarget()
    const outlet = Object.assign(document.createElement('div'), { beforeSwap: holdWhilePressed(target) })
    outlet.innerHTML = '<p>old</p>'
    document.body.append(outlet)
    const frame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((run) => {
      pointer(target, 'pointerdown')
      setTimeout(() => run(0), 0)
      return 0
    })
    new LitroRouter(outlet).setRoutes([{ path: location.pathname, component: 'x-next' }])
    await vi.waitFor(() => expect(frame).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 30))
    expect(outlet.querySelector('p')).not.toBeNull()
    pointer(target, 'pointerup')
    await vi.waitFor(() => expect(outlet.querySelector('p')).toBeNull())
    expect(outlet.querySelector('x-next')!.hasAttribute('hidden')).toBe(false)
    frame.mockRestore()
    outlet.remove()
  })
})

describe('the press head script', () => {
  type PressWindow = { __caribouPresses?: unknown }
  afterEach(() => { delete (window as unknown as PressWindow).__caribouPresses })

  it('keeps the presses that are down, for the app to read when it starts', () => {
    expect(earlyPresses()).toEqual([])
    // Listeners it adds to this window stay for later tests; each run makes
    // its own list, and only the latest is on the window.
    new Function(PRESS_SCRIPT)()
    pointer(window, 'pointerdown', 1)
    pointer(window, 'pointerdown', 2)
    pointer(window, 'pointerdown', 2)
    key(window, 'keydown')
    key(window, 'keydown', 'Enter')
    expect(earlyPresses()).toEqual([1, 2, 'Space'])
    pointer(window, 'pointerup', 1)
    key(window, 'keyup')
    expect(earlyPresses()).toEqual([2])
    pointer(window, 'pointercancel', 2)
    expect(earlyPresses()).toEqual([])
  })
})
