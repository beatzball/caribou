import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { showLoadFailed, type CaribouLoadFailed } from '../caribou-load-failed.js'

describe('the message for a page that did not load', () => {
  let outlet: HTMLElement
  let answer!: (ok: boolean) => void
  const retry = vi.fn(() => new Promise<boolean>((r) => { answer = r }))

  beforeEach(() => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    retry.mockClear()
    outlet = document.createElement('div')
    outlet.setAttribute('data-litro-settled', '')
    outlet.innerHTML = '<p>old page</p>'
    document.body.append(outlet)
  })
  afterEach(() => { outlet.remove(); vi.restoreAllMocks() })

  async function show(online: boolean) {
    expect(showLoadFailed(outlet, retry, online)).toBe(true)
    const el = outlet.firstElementChild as CaribouLoadFailed
    await el.updateComplete
    return {
      el,
      text: () => el.shadowRoot!.querySelector('[role="alert"] p')!.textContent,
      button: el.shadowRoot!.querySelector('button')!,
    }
  }

  it('takes the place of the old page, but not on a full load', () => {
    outlet.removeAttribute('data-litro-settled')
    expect(showLoadFailed(outlet, retry, true)).toBe(false)
    expect(outlet.textContent).toBe('old page')
    outlet.setAttribute('data-litro-settled', '')
    expect(showLoadFailed(outlet, retry, true)).toBe(true)
    expect(outlet.children).toHaveLength(1)
    expect(outlet.firstElementChild!.localName).toBe('caribou-load-failed')
  })

  it('no longer says offline once the browser is online, changes once, and does not retry by itself', async () => {
    const { el, text, button } = await show(false)
    expect(text()).toContain('You are offline')
    window.dispatchEvent(new Event('online'))
    await el.updateComplete
    expect(text()).not.toContain('offline')
    expect(button.isConnected).toBe(true)
    const said = text()
    window.dispatchEvent(new Event('offline'))
    window.dispatchEvent(new Event('online'))
    await el.updateComplete
    expect(text()).toBe(said)
    expect(retry).not.toHaveBeenCalled()
  })

  it('stops listening when it leaves', async () => {
    const remove = vi.spyOn(window, 'removeEventListener')
    const { el } = await show(false)
    el.remove()
    expect(remove).toHaveBeenCalledWith('online', expect.any(Function))
    window.dispatchEvent(new Event('online'))
    expect(el.offline).toBe(true)
  })

  it('asks once per Retry, and says so when nothing answers', async () => {
    const { el, text, button } = await show(false)
    button.click()
    button.click()
    expect(retry).toHaveBeenCalledTimes(1)
    await el.updateComplete
    expect(button.getAttribute('aria-disabled')).toBe('true')
    answer(false)
    await vi.waitFor(() => expect(text()).toContain('does not answer'))
    expect(button.getAttribute('aria-disabled')).toBe('false')
    button.click()
    expect(retry).toHaveBeenCalledTimes(2)
  })
})
