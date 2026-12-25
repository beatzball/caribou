import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { toUserKey } from '@beatzball/caribou-auth'
import { activeUserKey, users, type UserSession } from '@beatzball/caribou-state'
import '../caribou-landing.js'
import { signedInAs, type CaribouLanding } from '../caribou-landing.js'
import type { CaribouSigninForm } from '../caribou-signin-form.js'

async function mount(add = false): Promise<CaribouLanding> {
  const el = document.createElement('caribou-landing') as CaribouLanding
  el.add = add
  document.body.appendChild(el)
  await el.updateComplete
  return el
}

function session(name: string, server: string): UserSession {
  return {
    userKey: toUserKey(name, server), server, token: `T-${name}`, generation: `G-${name}`, vapidKey: '', account: null, createdAt: 0,
  }
}

function seed(...sessions: UserSession[]) {
  users.value = new Map(sessions.map((s) => [s.userKey, s]))
  activeUserKey.value = sessions.at(-1)?.userKey ?? null
}

const HEADING = 'Mastodon and Bluesky, read in one place.'
const PARTS = 'h1, caribou-error-banner, caribou-signin-form, caribou-front-posts'

describe('caribou-landing', () => {
  beforeEach(() => seed())
  afterEach(() => {
    document.body.replaceChildren()
    seed()
  })

  it('renders the heading and the intro inside <main>', async () => {
    const el = await mount()
    const main = el.shadowRoot!.querySelector('main')!
    expect(main.querySelector('h1')?.textContent).toBe(HEADING)
    expect(main.querySelector('.lead')?.textContent).toBe('New posts wait until you ask for them.')
  })

  it('renders the error banner above the sign-in panels', async () => {
    const el = await mount()
    const tags = [...el.shadowRoot!.querySelectorAll(PARTS)].map((c) => c.localName)
    expect(tags).toEqual(['h1', 'caribou-error-banner', 'caribou-signin-form', 'caribou-front-posts'])
  })

  // Bluesky is on for everyone (#169): no flag is read in the browser, so
  // the server render and the first client render both carry the panels.
  it('the panels are in the first render, with empty storage', async () => {
    localStorage.clear()
    const el = document.createElement('caribou-landing') as CaribouLanding
    let first: string[] = []
    const hook = el as unknown as { firstUpdated(...args: unknown[]): void }
    const origFirstUpdated = hook.firstUpdated
    hook.firstUpdated = function (this: CaribouLanding, ...args: unknown[]) {
      first = [...this.shadowRoot!.querySelectorAll(PARTS)].map((c) => c.localName)
      return origFirstUpdated.apply(this, args)
    }
    document.body.appendChild(el)
    await el.updateComplete
    await el.updateComplete
    expect(first).toEqual(['h1', 'caribou-error-banner', 'caribou-signin-form', 'caribou-front-posts'])
    expect([...el.shadowRoot!.querySelectorAll(PARTS)].map((c) => c.localName)).toEqual(first)
  })

  it('without add, a signed-in reader still gets the plain landing', async () => {
    seed(session('bob', 'two.example'))
    const el = await mount()
    expect(el.shadowRoot!.querySelector('h1')?.textContent).toBe(HEADING)
    expect(el.shadowRoot!.querySelector('.who')).toBeNull()
    expect(el.shadowRoot!.querySelector<CaribouSigninForm>('caribou-signin-form')!.add).toBe(false)
  })

  describe('add', () => {
    it('renders the add form: heading, who line, banner, panels in add mode, Cancel link', async () => {
      seed(session('bob', 'two.example'))
      const el = await mount(true)
      const main = el.shadowRoot!.querySelector('main')!
      expect(main.querySelector('h1')?.textContent).toBe('Add an account')
      const tags = [...main.children].map((c) => c.localName + (c.className ? `.${c.className}` : ''))
      expect(tags).toEqual(['h1', 'p', 'p.who', 'caribou-error-banner', 'caribou-signin-form', 'p.cancel'])
      expect((main.querySelector('caribou-signin-form') as CaribouSigninForm).add).toBe(true)
      const cancel = main.querySelector<HTMLAnchorElement>('.cancel a')!
      expect(cancel.getAttribute('href')).toBe('/home')
      expect(cancel.textContent).toBe('Cancel')
    })

    // The server cannot see the accounts; the first client render has to
    // match it, so the line is empty until the first update is done.
    it('the who line is empty in the first render, then names the account', async () => {
      seed(session('bob', 'two.example'))
      const el = document.createElement('caribou-landing') as CaribouLanding
      el.add = true
      let first = ''
      // Read the line between the first render and `firstUpdated`.
      const hook = el as unknown as { firstUpdated(...args: unknown[]): void }
      const origFirstUpdated = hook.firstUpdated
      hook.firstUpdated = function (this: CaribouLanding, ...args: unknown[]) {
        first = this.shadowRoot!.querySelector('.who')!.textContent!.trim()
        return origFirstUpdated.apply(this, args)
      }
      document.body.appendChild(el)
      await el.updateComplete
      await el.updateComplete
      expect(first).toBe('')
      expect(el.shadowRoot!.querySelector('.who')!.textContent!.trim()).toBe('You are signed in as @bob@two.example.')
    })

    it('follows the accounts after the first render', async () => {
      seed(session('bob', 'two.example'))
      const el = await mount(true)
      await el.updateComplete
      seed(session('alice', 'one.example'), session('bob', 'two.example'))
      await el.updateComplete
      expect(el.shadowRoot!.querySelector('.who')!.textContent!.trim())
        .toBe('You are signed in as @bob@two.example.')
      activeUserKey.value = toUserKey('alice', 'one.example')
      await el.updateComplete
      expect(el.shadowRoot!.querySelector('.who')!.textContent!.trim())
        .toBe('You are signed in as @alice@one.example.')
    })

    it('signed out (a stale link): the plain landing after hydration', async () => {
      const el = await mount(true)
      await el.updateComplete
      expect(el.shadowRoot!.querySelector('h1')!.textContent).toBe(HEADING)
      expect(el.shadowRoot!.querySelector('.who')).toBeNull()
      expect(el.shadowRoot!.querySelector('.cancel')).toBeNull()
      expect(el.shadowRoot!.querySelector<CaribouSigninForm>('caribou-signin-form')!.add).toBe(false)
    })

    it('the last account signs out elsewhere: the add form becomes the plain landing', async () => {
      seed(session('bob', 'two.example'))
      const el = await mount(true)
      await el.updateComplete
      expect(el.shadowRoot!.querySelector('h1')!.textContent).toBe('Add an account')
      seed()
      await el.updateComplete
      expect(el.shadowRoot!.querySelector('h1')!.textContent).toBe(HEADING)
    })

    it('the who line carries the full text in its title (a long handle may be cut)', async () => {
      seed(session('a-very-long-username-indeed', 'social.example-instance.org'))
      const el = await mount(true)
      await el.updateComplete
      const who = el.shadowRoot!.querySelector('.who')!
      expect(who.getAttribute('title')).toBe('You are signed in as @a-very-long-username-indeed@social.example-instance.org.')
      expect(who.textContent!.trim()).toBe(who.getAttribute('title'))
    })
  })
})

describe('signedInAs', () => {
  it('names the active account, or nothing', () => {
    expect(signedInAs(null)).toBe('')
    expect(signedInAs(session('bob', 'two.example'))).toBe('You are signed in as @bob@two.example.')
  })

  it('uses the loaded account handle when there is one', () => {
    const bob = { ...session('bob', 'two.example'), account: { acct: 'Bob' } as UserSession['account'] }
    expect(signedInAs(bob)).toBe('You are signed in as @Bob@two.example.')
  })
})
