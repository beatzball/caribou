import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  HOLD_LIMIT_MS, earlyPresses, holdFirstSwapWhilePressed, type UpdateCompletePrototype,
} from '../_first-swap.js'
import { PRESS_SCRIPT } from '../../server/lib/press-head.js'

// Runs the microtasks that are queued now, and the ones they queue.
async function microtasks() {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

// Whether `promise` has settled once the queued microtasks have run.
async function isDone(promise: Promise<unknown>): Promise<boolean> {
  let done = false
  void promise.then(() => { done = true })
  await microtasks()
  return done
}

function pointer(target: EventTarget, type: 'pointerdown' | 'pointerup' | 'pointercancel', pointerId = 1) {
  target.dispatchEvent(Object.assign(new Event(type), { pointerId }))
}

describe('the first swap waits while a pointer is down', () => {
  let target: EventTarget
  let proto: UpdateCompletePrototype
  let outlet: HTMLElement
  // `render` settles the page's own render; by default it is already done.
  let render: Promise<boolean>

  // The router's page for the first route: hidden, in the outlet.
  function incomingPage(): HTMLElement {
    const page = document.createElement('page-x')
    page.setAttribute('hidden', '')
    outlet.append(page)
    return page
  }
  const updateComplete = (page: Element) => proto.getUpdateComplete.call(page)

  beforeEach(() => {
    vi.useFakeTimers()
    target = new EventTarget()
    render = Promise.resolve(true)
    proto = { getUpdateComplete: () => render }
    outlet = document.createElement('litro-outlet')
    document.body.append(outlet)
  })

  afterEach(() => {
    vi.useRealTimers()
    outlet.remove()
  })

  it('does not wait when no pointer is down', async () => {
    holdFirstSwapWhilePressed(target, proto)
    const done = updateComplete(incomingPage())
    expect(await isDone(done)).toBe(true)
    expect(await done).toBe(true)
  })

  it('waits for the release, and for the click that follows it', async () => {
    holdFirstSwapWhilePressed(target, proto)
    pointer(target, 'pointerdown')
    const done = updateComplete(incomingPage())
    expect(await isDone(done)).toBe(false)
    pointer(target, 'pointerup')
    // The click runs in the task of the pointerup; the swap waits for the next one.
    expect(await isDone(done)).toBe(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(await isDone(done)).toBe(true)
  })

  it('a cancelled pointer makes no click, so it does not wait for one', async () => {
    holdFirstSwapWhilePressed(target, proto)
    pointer(target, 'pointerdown')
    const done = updateComplete(incomingPage())
    pointer(target, 'pointercancel')
    expect(await isDone(done)).toBe(true)
  })

  it('waits until every pointer is up', async () => {
    holdFirstSwapWhilePressed(target, proto)
    pointer(target, 'pointerdown', 1)
    pointer(target, 'pointerdown', 2)
    const done = updateComplete(incomingPage())
    pointer(target, 'pointerup', 1)
    await vi.advanceTimersByTimeAsync(0)
    expect(await isDone(done)).toBe(false)
    pointer(target, 'pointerup', 2)
    await vi.advanceTimersByTimeAsync(0)
    expect(await isDone(done)).toBe(true)
  })

  it('a second press before the first click has run keeps it waiting', async () => {
    holdFirstSwapWhilePressed(target, proto)
    pointer(target, 'pointerdown', 1)
    const done = updateComplete(incomingPage())
    pointer(target, 'pointerup', 1)
    pointer(target, 'pointerdown', 2)
    await vi.advanceTimersByTimeAsync(0)
    expect(await isDone(done)).toBe(false)
    pointer(target, 'pointerup', 2)
    await vi.advanceTimersByTimeAsync(0)
    expect(await isDone(done)).toBe(true)
  })

  it('a pointer that never comes up holds the swap only for the time limit', async () => {
    holdFirstSwapWhilePressed(target, proto)
    pointer(target, 'pointerdown')
    const done = updateComplete(incomingPage())
    await vi.advanceTimersByTimeAsync(HOLD_LIMIT_MS - 1)
    expect(await isDone(done)).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await isDone(done)).toBe(true)
  })

  it('a press that starts while the page renders holds it too', async () => {
    let rendered!: (value: boolean) => void
    render = new Promise((resolve) => { rendered = resolve })
    holdFirstSwapWhilePressed(target, proto)
    const done = updateComplete(incomingPage())
    pointer(target, 'pointerdown')
    rendered(true)
    expect(await isDone(done)).toBe(false)
    pointer(target, 'pointerup')
    await vi.advanceTimersByTimeAsync(0)
    expect(await isDone(done)).toBe(true)
  })

  it('a press from before the app ran holds the swap until its release', async () => {
    holdFirstSwapWhilePressed(target, proto, [7])
    const done = updateComplete(incomingPage())
    expect(await isDone(done)).toBe(false)
    pointer(target, 'pointerup', 7)
    await vi.advanceTimersByTimeAsync(0)
    expect(await isDone(done)).toBe(true)
  })

  it('a release of a press it never saw changes nothing', async () => {
    holdFirstSwapWhilePressed(target, proto)
    pointer(target, 'pointerdown', 1)
    const done = updateComplete(incomingPage())
    pointer(target, 'pointerup', 9)
    await vi.advanceTimersByTimeAsync(0)
    expect(await isDone(done)).toBe(false)
  })

  it('only the first swap waits', async () => {
    holdFirstSwapWhilePressed(target, proto)
    pointer(target, 'pointerdown')
    // The server's page: not hidden.
    const server = document.createElement('page-x')
    outlet.append(server)
    expect(await isDone(updateComplete(server))).toBe(true)
    // A later swap: the outlet has settled.
    outlet.setAttribute('data-litro-settled', '')
    expect(await isDone(updateComplete(incomingPage()))).toBe(true)
    // A page outside the router.
    const other = document.createElement('page-x')
    other.setAttribute('hidden', '')
    document.body.append(other)
    expect(await isDone(updateComplete(other))).toBe(true)
    other.remove()
  })
})

describe('the press head script', () => {
  type PressWindow = { __caribouPresses?: number[] }

  afterEach(() => {
    delete (window as unknown as PressWindow).__caribouPresses
  })

  it('keeps the pointers that are down, for the app to read when it starts', () => {
    expect(earlyPresses()).toEqual([])
    // Listeners it adds to this window stay for later tests; each run makes
    // its own list, and only the latest is on the window.
    new Function(PRESS_SCRIPT)()
    pointer(window, 'pointerdown', 1)
    pointer(window, 'pointerdown', 2)
    pointer(window, 'pointerdown', 2)
    expect(earlyPresses()).toEqual([1, 2])
    pointer(window, 'pointerup', 1)
    expect(earlyPresses()).toEqual([2])
    pointer(window, 'pointercancel', 2)
    expect(earlyPresses()).toEqual([])
  })
})
