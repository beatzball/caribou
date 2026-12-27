import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { activeUserKey, users, type UserSession } from '@beatzball/caribou-state'
import '../caribou-signin-form.js'
import * as session from '../_bluesky-session.js'
import { resetSignin, signinLeaving, type CaribouSigninForm } from '../caribou-signin-form.js'

const create = (parent: ParentNode = document.body, add = false): CaribouSigninForm => {
  const el = document.createElement('caribou-signin-form')
  el.add = add
  parent.appendChild(el)
  return el
}
const tick = () => new Promise((r) => setTimeout(r, 0))
async function settle(el: CaribouSigninForm) {
  await tick()
  await el.updateComplete
  await el.updateComplete
}
async function mount(add = false) {
  const el = create(document.body, add)
  await settle(el)
  return el
}
const $ = <T extends HTMLElement = HTMLElement>(el: CaribouSigninForm, s: string) => el.shadowRoot!.querySelector<T>(s)
const input = (el: CaribouSigninForm) => $<HTMLInputElement>(el, 'input')!
const go = (el: CaribouSigninForm) => $<HTMLElement & { label: string; variant: string; loading: boolean }>(el, '#go')!
/** The arrow's name: it shows no words. */
const button = (el: CaribouSigninForm) => go(el).label
/** What the page says under the field, and what a screen reader hears. */
const words = (el: CaribouSigninForm) => ['.next .needs-script', '[role="status"]'].map((s) => $(el, s)!.textContent!.trim())
const alertText = (el: CaribouSigninForm) => $(el, '[role="alert"]')?.textContent ?? null
function type(el: CaribouSigninForm, text: string) {
  input(el).value = text
  input(el).dispatchEvent(new Event('input', { bubbles: true, composed: true }))
}
const submit = (el: CaribouSigninForm) =>
  $(el, 'form')!.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }))
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const never = <T>() => new Promise<T>(() => {})

let fakeLocation: { href: string }
let fetchSpy: MockInstance<typeof fetch>
beforeEach(() => {
  resetSignin()
  fakeLocation = { href: 'http://localhost/' }
  vi.stubGlobal('location', fakeLocation)
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('not expected'))
})
afterEach(() => {
  document.body.replaceChildren()
  users.value = new Map()
  activeUserKey.value = null
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
function signIn() {
  const session = { userKey: 'alice@one.example', server: 'one.example', token: 'T', vapidKey: '', account: null, createdAt: 0 } as unknown as UserSession
  users.value = new Map([[session.userKey, session]])
  activeUserKey.value = session.userKey
}
const sent = () => fetchSpy.mock.calls.map(([url, init]) => [url, JSON.parse(init!.body as string)])

describe('caribou-signin-form', () => {
  it('goes to the Mastodon server the text names', async () => {
    fetchSpy.mockResolvedValue(answer({ authorizeUrl: 'https://example.social/oauth/authorize?x=1' }))
    const el = await mount()
    type(el, '@alice@example.social')
    await settle(el)
    expect(button(el)).toBe('Continue to example.social')
    expect(fetchSpy).not.toHaveBeenCalled()
    submit(el)
    await settle(el)
    expect(sent()).toEqual([['/api/signin/start', { server: 'example.social' }]])
    expect(fakeLocation.href).toBe('https://example.social/oauth/authorize?x=1')
  })

  it('goes to Bluesky, and shows the message a failed start answers', async () => {
    const start = vi.spyOn(session, 'startBlueskySignIn').mockResolvedValue('Bluesky sign-in needs site storage.')
    const el = await mount()
    type(el, ' @alice.example.com ')
    submit(el)
    await settle(el)
    expect(start).toHaveBeenCalledWith('alice.example.com', expect.anything())
    expect(alertText(el)).toBe('Bluesky sign-in needs site storage.')
    expect(button(el)).toBe('Continue to Bluesky')
  })

  it.each([
    [{ mastodon: true, bluesky: false }, 'example.social'],
    [{ mastodon: false, bluesky: true }, null],
  ])('a check with one yes goes on: %j', async (check, server) => {
    const start = vi.spyOn(session, 'startBlueskySignIn').mockReturnValue(never())
    fetchSpy.mockResolvedValueOnce(answer(check)).mockReturnValueOnce(never())
    const el = await mount()
    type(el, 'example.social')
    submit(el)
    await settle(el)
    expect(sent()[0]).toEqual(['/api/signin/check', { name: 'example.social' }])
    if (server) expect(sent()[1]).toEqual(['/api/signin/start', { server }])
    else expect(start).toHaveBeenCalledWith('example.social', expect.anything())
  })

  it.each([
    ['both', () => answer({ mastodon: true, bluesky: true })],
    ['none', () => answer({ mastodon: false, bluesky: false })],
    ['a refusal', () => answer({}, 429)],
    ['Mastodon only, but Bluesky could not tell', () => answer({ mastodon: true, bluesky: null })],
    ['Bluesky only, but Mastodon could not tell', () => answer({ mastodon: null, bluesky: true })],
  ])('%s: asks, and does what the reader says', async (_name, check) => {
    const start = vi.spyOn(session, 'startBlueskySignIn').mockReturnValue(never())
    fetchSpy.mockResolvedValueOnce(check())
    const el = await mount()
    type(el, 'example.social')
    submit(el)
    await settle(el)
    expect(start).not.toHaveBeenCalled()
    expect($(el, '#ask')!.textContent).toBe('What is example.social?')
    $(el, '#is-bluesky')!.click()
    await settle(el)
    expect(button(el)).toBe('Continue to Bluesky')
    expect(words(el)).toEqual(Array(2).fill('You sign in as example.social on Bluesky. Caribou does not see your password.'))
    submit(el)
    await settle(el)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(start).toHaveBeenCalledWith('example.social', expect.anything())
  })

  it('new text drops the answer on its way for the old text', async () => {
    let check!: (r: Response) => void
    fetchSpy.mockReturnValueOnce(new Promise((r) => { check = r }))
    const el = await mount()
    type(el, 'example.social')
    submit(el)
    await settle(el)
    expect(button(el)).toBe('Connecting…')
    type(el, 'other.example')
    check(answer({ mastodon: true, bluesky: false }))
    await settle(el)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(button(el)).toBe('Continue')
  })

  describe('a start that the reader left behind', () => {
    const GO = answer({ authorizeUrl: 'https://one.example/oauth/authorize' })
    let signals: AbortSignal[], late: ((r: Response) => void)[]
    beforeEach(() => {
      signals = []; late = []
      fetchSpy.mockImplementation((_url, init) => {
        signals.push(init!.signal!)
        return new Promise((r) => { late.push(r) })
      })
    })

    it.each([
      ['new text', (el: CaribouSigninForm) => type(el, '@alice@two.example')],
      ['leaving the page', (el: CaribouSigninForm) => el.remove()],
      ['Back from the page cache', () => window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))],
    ])('%s: a late Mastodon answer moves nobody', async (_name, leave) => {
      const el = await mount()
      type(el, '@alice@one.example')
      submit(el)
      await settle(el)
      leave(el)
      expect(signals[0]!.aborted).toBe(true)
      late[0]!(GO.clone())
      await settle(el)
      expect(fakeLocation.href).toBe('http://localhost/')
      expect(alertText(el)).toBeNull()
    })

    it('a second start waits for the end of the first, and only it moves the reader', async () => {
      let running = 0, most = 0
      fetchSpy.mockImplementation((_url, init) => new Promise((resolve, reject) => {
        most = Math.max(most, ++running)
        const { server } = JSON.parse(init!.body as string) as { server: string }
        // The end of an aborted request comes a little later.
        init!.signal!.addEventListener('abort', () => setTimeout(() => { running--; reject(new Error('aborted')) }, 5))
        if (server === 'two.example') { running--; resolve(answer({ authorizeUrl: 'https://two.example/a' })) }
      }))
      const el = await mount()
      type(el, '@alice@one.example')
      submit(el)
      await settle(el)
      type(el, '@alice@two.example')
      submit(el)
      await vi.waitFor(() => expect(fakeLocation.href).toBe('https://two.example/a'))
      expect(most).toBe(1)
      // It stays busy: the other page is on its way.
      expect(button(el)).toBe('Connecting…')
    })

    it('new text while the other page loads stops that load', async () => {
      const stop = vi.spyOn(window, 'stop').mockImplementation(() => {})
      const el = await mount()
      type(el, '@alice@one.example')
      submit(el)
      await settle(el)
      late[0]!(GO.clone())
      await settle(el)
      expect(signinLeaving()).toBe(true)
      type(el, '@alice@two.example')
      expect(stop).toHaveBeenCalledTimes(1)
      expect(signinLeaving()).toBe(false)
    })

    it('leaving during the check starts nothing', async () => {
      const el = await mount()
      type(el, 'one.example')
      submit(el)
      await settle(el)
      el.remove()
      late[0]!(answer({ mastodon: true, bluesky: false }))
      await settle(el)
      expect(fetchSpy).toHaveBeenCalledTimes(1)
    })

    it('Bluesky: a start that ends as cancelled leaves no page on its way', async () => {
      vi.spyOn(session, 'startBlueskySignIn').mockImplementation(async (_who, opts) => {
        opts!.navigate!('https://auth.example.com/')
        return 'Sign-in was cancelled.'
      })
      const el = await mount()
      type(el, 'a.bsky.social')
      submit(el)
      await settle(el)
      expect(fakeLocation.href).toBe('https://auth.example.com/')
      expect(alertText(el)).toBe('Sign-in was cancelled.')
      expect(signinLeaving()).toBe(false)
    })

    it('Bluesky: new text and leaving end the start', async () => {
      const start = vi.spyOn(session, 'startBlueskySignIn').mockReturnValue(never())
      const el = await mount()
      type(el, 'a.bsky.social')
      submit(el)
      await settle(el)
      type(el, 'b.bsky.social')
      expect(start.mock.calls[0]![1]!.signal!.aborted).toBe(true)
    })
  })

  it('a failed start after a check shows the choice again, with the error', async () => {
    fetchSpy.mockResolvedValueOnce(answer({ mastodon: true, bluesky: false })).mockResolvedValueOnce(answer({}, 502))
    const el = await mount()
    type(el, 'example.social')
    submit(el)
    await settle(el)
    expect(alertText(el)).toBe('Could not reach example.social. Check the spelling and try again.')
    expect($(el, '#is-bluesky')).not.toBeNull()
    expect(button(el)).toBe('Continue')
  })

  it('an address whose name is a handle: the check sends the handle, the reader can say server', async () => {
    const start = vi.spyOn(session, 'startBlueskySignIn').mockReturnValue(never())
    fetchSpy.mockResolvedValueOnce(answer({ mastodon: false, bluesky: true })).mockResolvedValueOnce(answer({ mastodon: false, bluesky: false }))
    const el = await mount()
    type(el, 'https://alice.example.com')
    submit(el)
    await settle(el)
    expect(start).toHaveBeenLastCalledWith('alice.example.com', expect.anything())
    type(el, 'https://pds.example.com')
    submit(el)
    await vi.waitFor(() => expect($(el, '#is-server')).not.toBeNull())
    $(el, '#is-server')!.click()
    await settle(el)
    expect(words(el)).toEqual(Array(2).fill('You sign in at pds.example.com, your Bluesky server. Caribou does not see your password.'))
    submit(el)
    await vi.waitFor(() => expect(start).toHaveBeenLastCalledWith('https://pds.example.com', expect.anything()))
  })

  it.each(['', 'alice'])('%j sends nothing and says what to type', async (text) => {
    const el = await mount()
    type(el, text)
    submit(el)
    await settle(el)
    expect(alertText(el)).toContain('Type the full handle')
    expect(el.shadowRoot!.activeElement).toBe(input(el))
    type(el, 'alice.bsky.social')
    await settle(el)
    expect(alertText(el)).toBeNull()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('the arrow lights up with text, and is never out of use', async () => {
    const el = await mount()
    const inner = () => go(el).shadowRoot!.querySelector('button')!
    for (const [text, variant] of [['', 'secondary'], ['a', 'primary'], ['  ', 'secondary'], ['@alice@example.social', 'primary']] as const) {
      type(el, text)
      await settle(el)
      expect(go(el).variant).toBe(variant)
      expect(inner().disabled).toBe(false)
      expect(inner().hasAttribute('aria-disabled')).toBe(false)
    }
  })

  it('a press with no text says what to type, and puts the focus in the field', async () => {
    const el = await mount()
    go(el).click()
    await vi.waitFor(() => expect(alertText(el)).toContain('Type the full handle'))
    expect(el.shadowRoot!.activeElement).toBe(input(el))
  })

  it('names a server it could not reach, a limit and a network error', async () => {
    const el = await mount()
    type(el, '@alice@example.social')
    for (const [reply, words] of [
      [() => Promise.resolve(answer({}, 502)), 'Could not reach example.social. Check the spelling, or type the name of your server.'],
      [() => Promise.resolve(answer({}, 429)), 'Too many tries.'],
      [() => Promise.reject(new TypeError('x')), 'Network error'],
    ] as const) {
      fetchSpy.mockImplementationOnce(reply)
      submit(el)
      await settle(el)
      expect(alertText(el)).toContain(words)
    }
  })

  it('speaks the words once the reader stops typing', async () => {
    vi.useFakeTimers()
    try {
      const el = create()
      await vi.advanceTimersByTimeAsync(0)
      const status = () => $(el, '[role="status"]')!.textContent!.trim()
      type(el, '@alice@example.so')
      await vi.advanceTimersByTimeAsync(500)
      type(el, '@alice@example.social')
      await vi.advanceTimersByTimeAsync(500)
      expect(status()).toBe('')
      await vi.advanceTimersByTimeAsync(300)
      const words = 'You sign in at example.social. Caribou does not see your password.'
      expect(status()).toBe(words)
      type(el, 'home.example')
      await vi.advanceTimersByTimeAsync(0)
      expect(status()).toBe('')
      fetchSpy.mockResolvedValueOnce(answer({ mastodon: false, bluesky: false }))
      submit(el)
      await vi.advanceTimersByTimeAsync(800)
      expect(status()).toBe('')
      $(el, '#is-mastodon')!.click()
      await vi.advanceTimersByTimeAsync(0)
      expect(status()).toBe(words.replace('example.social', 'home.example'))
    } finally { vi.useRealTimers() }
  })
})

// The router's swap on a full page load (#169): the server's page stays live
// while a second page renders hidden next to it, then the first is removed.
describe('caribou-signin-form across the router swap', () => {
  function outlet() {
    const el = document.createElement('litro-outlet')
    el.tabIndex = -1
    document.body.appendChild(el)
    return el
  }
  async function hidden(into: HTMLElement, add = false) {
    const page = document.createElement('div')
    page.setAttribute('hidden', '')
    into.appendChild(page)
    const el = create(page, add)
    await settle(el)
    const show = async () => {
      for (const c of [...into.children]) if (c !== page) c.remove()
      page.removeAttribute('hidden')
      into.setAttribute('data-litro-settled', '')
      into.focus()
      await new Promise((r) => setTimeout(r, 20))
    }
    return { el, show }
  }

  it('text typed before or while the second page waits is in it; its first render is the server\'s', async () => {
    const first = await mount()
    type(first, '@alice@exam')
    const second = document.createElement('caribou-signin-form')
    const hook = second as unknown as { firstUpdated(): void }
    const orig = hook.firstUpdated
    let rendered = ''
    hook.firstUpdated = function () { rendered = button(second); orig.call(this) }
    document.body.appendChild(second)
    await settle(second)
    expect(rendered).toBe('Continue')
    expect(input(second).value).toBe('@alice@exam')
    type(first, '@alice@example.social')
    await settle(second)
    first.remove()
    expect(input(second).value).toBe('@alice@example.social')
    expect(button(second)).toBe('Continue to example.social')
  })

  it('a page after the server\'s, which stayed, does not take the focus the field had', async () => {
    const out = outlet()
    const first = create(out)
    await settle(first)
    input(first).focus()
    out.setAttribute('data-litro-settled', '')
    const later = await hidden(out)
    await later.show()
    expect(document.activeElement).toBe(out)
  })

  it('focus returns to the field, once', async () => {
    const out = outlet()
    const first = create(out)
    await settle(first)
    input(first).focus()
    const second = await hidden(out)
    await second.show()
    expect(second.el.shadowRoot!.activeElement).toBe(input(second.el))
    // Away, and back in the field; then a later visit.
    out.focus()
    input(second.el).focus()
    const later = await hidden(out)
    await later.show()
    expect(document.activeElement).toBe(out)
  })

  it('on /?add the field takes the focus on each visit, also when the outlet had it', async () => {
    signIn()
    const out = outlet()
    for (let i = 0; i < 2; i++) {
      out.focus()
      const { el, show } = await hidden(out, true)
      expect(el.shadowRoot!.activeElement).toBeNull()
      await show()
      expect(el.shadowRoot!.activeElement).toBe(input(el))
    }
  })

  it('on /?add signed out the field never takes the focus by itself', async () => {
    const out = outlet()
    const { el, show } = await hidden(out, true)
    await show()
    expect(document.activeElement).toBe(out)
    expect(el.shadowRoot!.activeElement).toBeNull()
    expect((await mount(true)).shadowRoot!.activeElement).toBeNull()
  })

  it('/?add sends add: true', async () => {
    signIn()
    fetchSpy.mockReturnValue(never())
    const el = await mount(true)
    expect(el.shadowRoot!.activeElement).toBe(input(el))
    type(el, '@bob@two.example')
    submit(el)
    await settle(el)
    expect(sent()).toEqual([['/api/signin/start', { server: 'two.example', add: true }]])
  })

  it('a sign-in started before the swap shows on the new page, and is not started twice', async () => {
    let fail!: (message: string) => void
    const start = vi.spyOn(session, 'startBlueskySignIn').mockReturnValue(new Promise<string>((r) => { fail = r }))
    const first = await mount()
    type(first, 'nope.bsky.social')
    submit(first)
    const second = await mount()
    first.remove()
    expect(button(second)).toBe('Connecting…')
    submit(second)
    expect(start).toHaveBeenCalledTimes(1)
    fail('No account with that handle.')
    await settle(second)
    expect(alertText(second)).toContain('No account')
  })

  it('Back from the page cache gives a form that can be sent again; the old answer changes nothing', async () => {
    let late!: (message: string) => void
    const start = vi.spyOn(session, 'startBlueskySignIn')
      .mockReturnValueOnce(new Promise<string>((r) => { late = r })).mockReturnValueOnce(never())
    const el = await mount()
    type(el, 'alice.bsky.social')
    submit(el)
    await settle(el)
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: false }))
    await settle(el)
    expect(button(el)).toBe('Connecting…')
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    await settle(el)
    expect(button(el)).toBe('Continue to Bluesky')
    submit(el)
    late('No account with that handle.')
    await settle(el)
    expect(start).toHaveBeenCalledTimes(2)
    expect(button(el)).toBe('Connecting…')
    expect(alertText(el)).toBeNull()
  })

  it('an error goes when the reader leaves the page; the text stays', async () => {
    const first = await mount()
    type(first, 'alice')
    submit(first)
    await settle(first)
    expect(alertText(first)).not.toBeNull()
    first.remove()
    const later = await mount()
    expect(alertText(later)).toBeNull()
    expect(input(later).value).toBe('alice')
  })
})
