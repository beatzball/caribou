import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LitroRouter } from '@beatzball/litro-router'
import '../caribou-status-card.js'
import type { CaribouStatusCard, StatusCardVariant } from '../caribou-status-card.js'

// A tap on a post's text opens its thread (#361).

const goSpy = vi.spyOn(LitroRouter, 'go').mockImplementation(async () => {})
const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)

const account = (acct: string) => ({ id: acct, acct, username: acct, displayName: acct, avatar: '', avatarStatic: '' })
const post = (over: Record<string, unknown> = {}) => ({
  id: '1', content: '<p>words here <a href="https://example.com/a">a link</a></p>',
  account: account('dave'), createdAt: '2026-04-28T12:00:00Z', mentions: [], tags: [], ...over,
}) as unknown as CaribouStatusCard['status']

async function mount(status = post(), variant: StatusCardVariant = 'timeline', instance = 'example.social') {
  const el = document.createElement('caribou-status-card') as CaribouStatusCard
  el.instance = instance
  el.variant = variant
  el.status = status
  document.body.appendChild(el)
  await el.updateComplete
  await el.updateComplete
  return el
}

async function flush() {
  await Promise.resolve()
  await new Promise((r) => setTimeout(r, 0))
}

const at = (el: CaribouStatusCard, selector: string) => el.shadowRoot!.querySelector(selector)!

function fire(target: Element, type: string, init: MouseEventInit = {}) {
  const e = new MouseEvent(type, { bubbles: true, composed: true, cancelable: true, button: 0, ...init })
  target.dispatchEvent(e)
  return e
}

// The same, at a given time in ms.
function fireAt(target: Element, type: string, time: number) {
  const e = new MouseEvent(type, { bubbles: true, composed: true, cancelable: true, button: 0 })
  Object.defineProperty(e, 'timeStamp', { value: time })
  target.dispatchEvent(e)
}

async function click(target: Element, init: MouseEventInit = {}) {
  fire(target, 'pointerdown', init)
  const e = fire(target, 'click', init)
  await flush()
  return e
}

// Keeps happy-dom from following a real link.
const stop = (e: Event) => e.preventDefault()

describe('a tap on a post', () => {
  beforeEach(() => {
    document.body.replaceChildren()
    goSpy.mockClear()
    openSpy.mockClear()
    document.addEventListener('click', stop)
  })
  afterEach(() => {
    document.removeEventListener('click', stop)
    vi.spyOn(window, 'getSelection').mockRestore()
  })

  it('on its text opens the thread', async () => {
    const el = await mount()
    await click(at(el, '.status-content p'))
    expect(goSpy.mock.calls).toEqual([['/@dave@example.social/1']])
    expect(openSpy).not.toHaveBeenCalled()
  })

  it('on a boost opens the thread of the boosted post', async () => {
    const el = await mount(post({ id: '9', content: '', reblog: post({ id: '2', account: account('erin') }) }))
    await click(at(el, '.status-content p'))
    expect(goSpy.mock.calls).toEqual([['/@erin@example.social/2']])
  })

  it('on a warning line opens the thread, and on Show more does not', async () => {
    const el = await mount(post({ spoilerText: 'Finale' }))
    await click(at(el, '.cw-toggle'))
    expect(goSpy).not.toHaveBeenCalled()
    await click(at(el, '.spoiler'))
    expect(goSpy).toHaveBeenCalledTimes(1)
  })

  it('on a link or the action bar does not', async () => {
    const el = await mount()
    // The time link opens the thread by itself, once.
    await click(at(el, '.permalink'))
    expect(goSpy).toHaveBeenCalledTimes(1)
    goSpy.mockClear()
    for (const s of ['.status-content a', '.author strong', '.actions', '.actions caribou-icon-button']) {
      await click(at(el, s))
      await click(at(el, s), { ctrlKey: true })
      fire(at(el, s), 'auxclick', { button: 1 })
      // The author link opens the profile, by itself.
      expect(goSpy, s).not.toHaveBeenCalledWith('/@dave@example.social/1')
      expect(openSpy, s).not.toHaveBeenCalled()
    }
  })

  it('on media, a poll or a link card does not', async () => {
    const media = await mount(post({ mediaAttachments: [{ id: 'm', type: 'image', url: 'https://example.com/i.png', previewUrl: 'https://example.com/i.png' }] }))
    const poll = await mount(post({ poll: { id: 'p', options: [{ title: 'one', votesCount: 1 }], votesCount: 1, expired: true, multiple: false } }))
    const link = await mount(post({ card: { url: 'https://example.com/', title: 'T', description: '', type: 'link', image: null } }))
    for (const [el, s] of [[media, 'caribou-status-media'], [poll, 'caribou-status-poll'], [link, 'caribou-status-link-card']] as const) {
      await click(at(el, s))
      expect(goSpy, s).not.toHaveBeenCalled()
    }
  })

  it('on a quoted post opens only the quoted thread; on a quote note, the post', async () => {
    const quoted = post({ id: 'q1', account: account('erin') })
    const el = await mount(post({ quote: { state: 'accepted', quotedStatus: quoted } }))
    const quote = at(el, 'caribou-status-quote') as HTMLElement & { updateComplete: Promise<unknown> }
    await quote.updateComplete
    await click(quote.shadowRoot!.querySelector('.quote-content')!)
    expect(goSpy.mock.calls).toEqual([['/@erin@example.social/q1']])
    goSpy.mockClear()
    const gone = await mount(post({ quote: { state: 'deleted' } }))
    const note = at(gone, 'caribou-status-quote') as HTMLElement & { updateComplete: Promise<unknown> }
    await note.updateComplete
    await click(note.shadowRoot!.querySelector('.quote-note')!)
    expect(goSpy.mock.calls).toEqual([['/@dave@example.social/1']])
  })

  it('does nothing on the post the page is about', async () => {
    const el = await mount(post(), 'focused')
    await click(at(el, '.status-content p'))
    await click(at(el, '.status-content p'), { metaKey: true })
    expect(goSpy).not.toHaveBeenCalled()
    expect(openSpy).not.toHaveBeenCalled()
  })

  it('does nothing for a post Caribou has no page for', async () => {
    const el = await mount(post({ account: account('dotted.name'), url: 'https://other.example/p/1' }), 'timeline', '')
    await click(at(el, '.status-content p'))
    expect(goSpy).not.toHaveBeenCalled()
  })

  it('with Ctrl, Cmd or the middle button opens a new tab', async () => {
    const el = await mount()
    const words = at(el, '.status-content p')
    await click(words, { ctrlKey: true })
    await click(words, { metaKey: true })
    expect(fire(words, 'mousedown', { button: 1 }).defaultPrevented, 'no autoscroll').toBe(true)
    expect(fire(words, 'auxclick', { button: 1 }).defaultPrevented).toBe(true)
    fire(words, 'auxclick', { button: 2 })
    expect(openSpy.mock.calls).toEqual(Array(3).fill(['/@dave@example.social/1', '_blank', 'noopener']))
    expect(goSpy).not.toHaveBeenCalled()
  })

  it('with Shift or Alt is left to the browser', async () => {
    const el = await mount()
    await click(at(el, '.status-content p'), { shiftKey: true })
    await click(at(el, '.status-content p'), { altKey: true })
    expect(goSpy).not.toHaveBeenCalled()
  })

  it('that ends a drag, leaves text selected or clears a selection does not open it', async () => {
    const el = await mount()
    const words = at(el, '.status-content p')
    fire(words, 'pointerdown', { clientX: 10, clientY: 10 })
    fire(words, 'click', { clientX: 60, clientY: 10 })
    await flush()
    expect(goSpy, 'drag').not.toHaveBeenCalled()

    let text = 'words'
    vi.spyOn(window, 'getSelection').mockImplementation(() => ({ toString: () => text }) as Selection)
    fire(words, 'click')
    await flush()
    expect(goSpy, 'selected').not.toHaveBeenCalled()

    fire(words, 'pointerdown')
    text = ''
    fire(words, 'click')
    await flush()
    expect(goSpy, 'cleared').not.toHaveBeenCalled()
    await click(words)
    expect(goSpy, 'the next tap').toHaveBeenCalledTimes(1)
  })

  it('that is held long does not open it', async () => {
    const el = await mount()
    const words = at(el, '.status-content p')
    fireAt(words, 'pointerdown', 1000)
    fireAt(words, 'click', 1500)
    await flush()
    expect(goSpy, 'held').not.toHaveBeenCalled()
    fireAt(words, 'pointerdown', 2000)
    fireAt(words, 'click', 2400)
    await flush()
    expect(goSpy, 'the next tap').toHaveBeenCalledTimes(1)
  })

  it('that moves away and comes back does not open it, also when it leaves the post', async () => {
    const el = await mount()
    const words = at(el, '.status-content p')
    for (const [over, button, up] of [[words, 0, 'click'], [document.body, 0, 'click'], [document.body, 1, 'auxclick']] as const) {
      fire(words, 'pointerdown', { clientX: 10, clientY: 10, button })
      fire(over, 'pointermove', { clientX: 60, clientY: 10 })
      fire(over, 'pointermove', { clientX: 10, clientY: 10 })
      fire(words, up, { clientX: 10, clientY: 10, button })
      await flush()
    }
    expect(goSpy).not.toHaveBeenCalled()
    expect(openSpy).not.toHaveBeenCalled()
    // A hand that shakes a little is still a tap.
    fire(words, 'pointerdown', { clientX: 10, clientY: 10 })
    fire(words, 'pointermove', { clientX: 13, clientY: 12 })
    fire(words, 'click', { clientX: 12, clientY: 11 })
    await flush()
    expect(goSpy).toHaveBeenCalledTimes(1)
  })

  it('that closes an open menu does only that, with the main and the middle button', async () => {
    const el = await mount()
    const words = at(el, '.status-content p')
    const menu = document.createElement('caribou-menu')
    menu.label = 'More'
    document.body.append(menu)
    await menu.updateComplete
    for (const [button, up] of [[0, 'click'], [1, 'auxclick']] as const) {
      menu.show()
      fire(words, 'pointerdown', { button })
      menu.hide()
      fire(words, up, { button })
      await flush()
    }
    expect(goSpy).not.toHaveBeenCalled()
    expect(openSpy).not.toHaveBeenCalled()
    fire(words, 'pointerdown', { button: 1 })
    fire(words, 'auxclick', { button: 1 })
    expect(openSpy, 'a fresh middle click').toHaveBeenCalledTimes(1)
    // A menu taken off the page while open blocks nothing.
    menu.show()
    menu.remove()
    await click(words)
    expect(goSpy, 'a fresh tap').toHaveBeenCalledTimes(1)
  })

  it('asks for no post position: a press costs the same on a long page', async () => {
    const el = await mount()
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect')
    const walk = vi.spyOn(Element.prototype, 'querySelectorAll')
    const walkDoc = vi.spyOn(Document.prototype, 'querySelectorAll')
    fire(at(el, '.status-content p'), 'pointerdown')
    expect(rect).not.toHaveBeenCalled()
    expect(walk).not.toHaveBeenCalled()
    expect(walkDoc).not.toHaveBeenCalled()
    vi.restoreAllMocks()
    goSpy.mockImplementation(async () => {})
  })
})
