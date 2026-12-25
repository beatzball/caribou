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

async function mount(): Promise<CaribouRidge> {
  const el = document.createElement('caribou-ridge')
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
})
