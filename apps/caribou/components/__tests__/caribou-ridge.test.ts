import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../caribou-ridge.js'
import { resetRidge, type CaribouRidge } from '../caribou-ridge.js'

let seen: (on: boolean) => void
beforeEach(() => {
  localStorage.clear()
  resetRidge()
  vi.stubGlobal('IntersectionObserver', class {
    constructor(cb: (e: { isIntersecting: boolean }[]) => void) { seen = (on) => cb([{ isIntersecting: on }]) }
    observe() {}
    disconnect() {}
  })
})
afterEach(() => { document.body.replaceChildren(); vi.unstubAllGlobals() })

function create(): CaribouRidge {
  const el = document.createElement('caribou-ridge')
  el.innerHTML = '<p class="brand">Caribou</p><h1>Words</h1><p class="lead">Words</p><section class="signin"></section>'
  return el
}
async function mount(): Promise<CaribouRidge> {
  const el = create()
  document.body.appendChild(el)
  await el.updateComplete
  await el.updateComplete
  return el
}
const scene = (el: CaribouRidge) => el.shadowRoot!.querySelector('.scene')!
const button = (el: CaribouRidge) => el.shadowRoot!.querySelector<HTMLElement>('caribou-button')!

describe('caribou-ridge', () => {
  it('Stop and Start: the words say what the button does, and a later mount stays still', async () => {
    const el = await mount()
    expect(scene(el).classList.contains('moves')).toBe(true)
    expect(button(el).textContent).toBe('Stop motion')
    button(el).click()
    await el.updateComplete
    expect(scene(el).classList.contains('moves')).toBe(false)
    expect(button(el).textContent).toBe('Start motion')
    const later = await mount()
    expect(scene(later).classList.contains('moves')).toBe(false)
    button(later).click()
    await later.updateComplete
    expect(scene(later).classList.contains('moves')).toBe(true)
  })

  it('stays stopped on a later visit, and has not moved before that; Start ends it', async () => {
    button(await mount()).click()
    document.body.replaceChildren()
    resetRidge() // a new page: only the storage is left
    const el = document.createElement('caribou-ridge')
    const moved: boolean[] = []
    const updated = el.requestUpdate.bind(el)
    el.requestUpdate = (...a) => { updated(...a); void el.updateComplete.then(() => moved.push(scene(el).classList.contains('moves'))) }
    document.body.append(el)
    await el.updateComplete
    await new Promise((r) => setTimeout(r))
    expect(moved.length).toBeGreaterThan(0)
    expect(moved).not.toContain(true)
    expect(button(el).textContent).toBe('Start motion')
    button(el).click()
    resetRidge()
    expect(scene(await mount()).classList.contains('moves')).toBe(true)
  })

  it('with the storage blocked, Stop still works while the page is open', async () => {
    vi.stubGlobal('localStorage', new Proxy({}, { get() { throw new DOMException('blocked', 'SecurityError') } }))
    const el = await mount()
    expect(scene(el).classList.contains('moves')).toBe(true)
    button(el).click()
    await el.updateComplete
    expect(scene(el).classList.contains('moves')).toBe(false)
    expect(scene(await mount()).classList.contains('moves')).toBe(false)
  })

  it('stands still while it is off the screen', async () => {
    const el = await mount()
    seen(false)
    await el.updateComplete
    expect(scene(el).classList.contains('moves')).toBe(false)
    seen(true)
    await el.updateComplete
    expect(scene(el).classList.contains('moves')).toBe(true)
  })

  describe('the flights', () => {
    let animate: ReturnType<typeof vi.fn>, cancelled: number, hidden: boolean
    let reduced: { matches: boolean; change?: () => void }
    beforeEach(() => {
      vi.useFakeTimers()
      cancelled = 0
      hidden = false
      reduced = { matches: false }
      animate = vi.fn(() => ({ cancel: () => { cancelled++ } }))
      Object.assign(Element.prototype, { animate })
      vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
      vi.stubGlobal('matchMedia', () => ({
        get matches() { return reduced.matches },
        addEventListener: (_: string, f: () => void) => { reduced.change = f },
        removeEventListener: () => { reduced.change = undefined },
      }))
    })
    afterEach(() => {
      document.body.replaceChildren()
      delete (Element.prototype as Partial<Element>).animate
      vi.restoreAllMocks()
      vi.useRealTimers()
    })
    const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)
    const up = (el: CaribouRidge) => el.shadowRoot!.querySelectorAll('.up').length
    /** What the ridge listens to on the document, and what it observes. */
    function follow() {
      const on = new Set<unknown>(), observed = new Set<unknown>()
      const [add, remove] = [document.addEventListener.bind(document), document.removeEventListener.bind(document)]
      vi.spyOn(document, 'addEventListener').mockImplementation((type: string, f: EventListenerOrEventListenerObject) => { if (type === 'visibilitychange') on.add(f); add(type, f) })
      vi.spyOn(document, 'removeEventListener').mockImplementation((type: string, f: EventListenerOrEventListenerObject) => { if (type === 'visibilitychange') on.delete(f); remove(type, f) })
      vi.stubGlobal('IntersectionObserver', class {
        observe() { observed.add(this) }
        disconnect() { observed.delete(this) }
      })
      return () => ({ listeners: on.size, media: !!reduced.change, observers: observed.size, timers: vi.getTimerCount() })
    }
    const NOTHING = { listeners: 0, media: false, observers: 0, timers: 0 }
    const show = (on: boolean) => { hidden = !on; document.dispatchEvent(new Event('visibilitychange')) }

    it('the first after 3 s, then one each 20 s; one or two look up, one after the other, and down again', async () => {
      const el = await mount()
      await pass(2900)
      expect(animate).not.toHaveBeenCalled()
      await pass(100)
      expect(animate).toHaveBeenCalledTimes(1)
      expect(up(el)).toBe(0)
      await pass(300)
      expect(up(el)).toBe(1)
      await pass(400)
      expect(up(el)).toBe(2)
      await pass(4500)
      expect(up(el)).toBe(0)
      for (let n = 2; n < 12; n++) {
        await pass(20_000 - 5200)
        await pass(1000)
        expect(animate).toHaveBeenCalledTimes(n)
        expect([1, 2]).toContain(up(el))
        await pass(4200)
        expect(up(el)).toBe(0)
      }
    })

    it('removed before its first update: nothing runs, until it is on a page again', async () => {
      const left = follow()
      const el = create()
      document.body.append(el)
      el.remove()
      await pass(0)
      expect(el.hasUpdated).toBe(true)
      expect(left()).toEqual(NOTHING)
      await pass(60_000)
      expect(animate).not.toHaveBeenCalled()
      document.body.append(el)
      await pass(0)
      expect(left()).toEqual({ listeners: 1, media: true, observers: 1, timers: 1 })
    })

    it('removed with an update waiting: that update starts nothing', async () => {
      const left = follow()
      const el = await mount()
      show(false)
      await pass(0)
      show(true)
      el.remove()
      await pass(0)
      expect(left()).toEqual(NOTHING)
      await pass(60_000)
      expect(animate).not.toHaveBeenCalled()
    })

    it.each<[string, (el: CaribouRidge) => void, (el: CaribouRidge) => void]>([
      ['Stop motion', (el) => button(el).click(), (el) => button(el).click()],
      ['off the screen', () => seen(false), () => seen(true)],
      ['a hidden tab', () => show(false), () => show(true)],
      ['reduced motion', () => { reduced.matches = true; reduced.change!() }, () => { reduced.matches = false; reduced.change!() }],
      ['leaving the page', (el) => el.remove(), (el) => { document.body.append(el) }],
    ])('%s ends a flight and leaves no timer; after it, the next one waits its time and is only one', async (_name, stop, start) => {
      const el = await mount()
      await pass(3700)
      expect(up(el)).toBe(2)
      stop(el)
      await pass(0)
      expect(up(el)).toBe(0)
      expect(cancelled).toBe(1)
      expect(vi.getTimerCount()).toBe(0)
      await pass(600_000)
      expect(animate).toHaveBeenCalledTimes(1)
      start(el)
      await pass(2900)
      expect(animate).toHaveBeenCalledTimes(1)
      await pass(200)
      expect(animate).toHaveBeenCalledTimes(2)
      // And between two flights.
      await pass(10_000)
      stop(el)
      await pass(0)
      expect(vi.getTimerCount()).toBe(0)
    })
  })
})
