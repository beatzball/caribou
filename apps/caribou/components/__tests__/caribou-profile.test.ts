import { afterEach, describe, expect, it, vi } from 'vitest'
import { batch, type Signal } from '@preact/signals-core'
import type { Account, Status, TimelinePage } from '@beatzball/caribou-mastodon-client'
import {
  activeClient, activeUserKey, addUserSession, cacheStatus, statusCache, users,
  type ProfileStore, type UserSession,
} from '@beatzball/caribou-state'
import '../caribou-profile.js'
import type { CaribouProfile, ProfileInitial } from '../caribou-profile.js'
import type { CaribouProfileHeader } from '../caribou-profile-header.js'
import type { CaribouStatusCard } from '../caribou-status-card.js'

const ACCOUNT = {
  id: '42', acct: 'alice@example.social', username: 'alice', displayName: 'A',
  avatar: '', avatarStatic: '', note: '', followersCount: 0, followingCount: 0,
  statusesCount: 0, header: '', headerStatic: '',
} as unknown as Account

function status(id: string): Status {
  return {
    id, content: `<p>post ${id}</p>`, account: ACCOUNT, createdAt: '2026-04-28T12:00:00Z',
  } as unknown as Status
}
const STATUS = status('210')

function initialOf(statuses: Status[], nextCursor: string | null = null): ProfileInitial {
  return { account: ACCOUNT, statuses, nextCursor, tab: 'posts' }
}

// A page as the Mastodon client answers it: the cursor is the last id.
function pageOf(statuses: Status[]): TimelinePage {
  return Object.assign(statuses, { nextCursor: statuses[statuses.length - 1]?.id ?? null })
}

// One macrotask: lets the store's async work and the renders it causes finish.
const flush = () => new Promise<void>((r) => setTimeout(r, 0))

async function mount(props: Partial<Pick<CaribouProfile, 'handle' | 'tab' | 'initial' | 'instance'>>): Promise<CaribouProfile> {
  const el = document.createElement('caribou-profile') as CaribouProfile
  el.handle = props.handle ?? 'alice@example.social'
  if (props.tab) el.tab = props.tab
  if (props.initial) el.initial = props.initial
  if (props.instance) el.instance = props.instance
  document.body.appendChild(el)
  await flush()
  await el.updateComplete
  return el
}

function cards(el: CaribouProfile): CaribouStatusCard[] {
  return [...el.shadowRoot!.querySelectorAll<CaribouStatusCard>('ul > li > caribou-status-card')]
}

function signIn(): NonNullable<typeof activeClient.value> {
  addUserSession({
    userKey: 'alice@example.social', server: 'example.social', token: 'TOKEN',
    vapidKey: '', account: ACCOUNT, createdAt: 1,
  } as unknown as UserSession)
  return activeClient.value!
}

const retryOf = (el: CaribouProfile) => el.shadowRoot!
  .querySelector<HTMLElement & { loading: boolean }>('.posts-failed caribou-button[data-action="retry"]')
const emptyOf = (el: CaribouProfile) => el.shadowRoot!.querySelector('.empty')?.textContent?.trim() ?? null

afterEach(() => {
  document.body.replaceChildren()
  activeUserKey.value = null
  users.value = new Map()
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('<caribou-profile>', () => {
  it('hands the instance to the header, which needs it to follow across instances', async () => {
    const el = await mount({ instance: 'example.social', initial: initialOf([STATUS]) })
    const header = el.shadowRoot!.querySelector<CaribouProfileHeader>('caribou-profile-header')!
    expect(header.instance).toBe('example.social')
  })

  it('mounts header + tabs + status list when initial is provided', async () => {
    const el = await mount({ tab: 'media', initial: { ...initialOf([STATUS]), tab: 'media' } })
    const root = el.shadowRoot!
    expect(root.querySelector('caribou-profile-header')).toBeTruthy()
    const tabs = root.querySelector('caribou-profile-tabs')!
    expect(tabs.getAttribute('handle')).toBe('alice@example.social')
    expect(tabs.getAttribute('tab')).toBe('media')
    expect(cards(el).length).toBe(1)
    expect(root.querySelector('.loading')).toBeNull()
  })

  it('renders each card as a timeline card that carries its status id and status', async () => {
    const el = await mount({ initial: initialOf([STATUS, status('209')]) })
    const [first, second] = cards(el)
    expect(first!.getAttribute('variant')).toBe('timeline')
    expect(first!.dataset.statusId).toBe('210')
    expect(first!.status).toBe(STATUS)
    expect(second!.dataset.statusId).toBe('209')
  })

  it('shows the pinned posts first, marked, and only them', async () => {
    const el = await mount({ initial: { ...initialOf([STATUS]), pinned: [status('7')] } })
    expect(cards(el).map((c) => [c.dataset.statusId, c.pinned])).toEqual([['7', true], ['210', false]])
    await cards(el)[0]!.updateComplete
    expect(cards(el)[0]!.shadowRoot!.querySelector('.pinned')!.textContent).toBe('Pinned')
    expect(cards(el)[1]!.shadowRoot!.querySelector('.pinned')).toBeNull()
  })

  it('an account with only a pinned post is not empty', async () => {
    const el = await mount({ initial: { ...initialOf([]), pinned: [status('7')] } })
    expect(emptyOf(el)).toBeNull()
  })

  it('passes the account object to the header', async () => {
    const el = await mount({ initial: initialOf([STATUS]) })
    const header = el.shadowRoot!.querySelector<CaribouProfileHeader>('caribou-profile-header')!
    expect(header.account).toBe(ACCOUNT)
    expect(header.hasAttribute('account')).toBe(false)
  })

  it('renders the header and tabs over an empty list when the account has no posts', async () => {
    const el = await mount({ initial: initialOf([]) })
    expect(el.shadowRoot!.querySelector('caribou-profile-header')).toBeTruthy()
    expect(cards(el).length).toBe(0)
    expect(el.shadowRoot!.querySelector('a[rel="next"]')).toBeNull()
  })

  it('shows Loading… while it has no account', async () => {
    const el = await mount({})
    expect(el.shadowRoot!.querySelector('.loading')?.textContent).toBe('Loading…')
    expect(el.shadowRoot!.querySelector('caribou-profile-header')).toBeNull()
  })

  it('reflects handle and tab to attributes', async () => {
    const el = await mount({ tab: 'replies', initial: initialOf([]) })
    expect(el.getAttribute('handle')).toBe('alice@example.social')
    expect(el.getAttribute('tab')).toBe('replies')
  })
})

describe('<caribou-profile> — without initial (own profile)', () => {
  it('looks the account up through the signed-in client and loads the first page', async () => {
    const client = signIn()
    const lookup = vi.spyOn(client, 'lookupAccount').mockResolvedValue(ACCOUNT)
    const list = vi.spyOn(client, 'fetchAccountStatuses').mockResolvedValue(pageOf([status('5'), status('4')]))
    const el = await mount({ handle: '@alice@example.social', tab: 'replies' })
    await flush()
    await el.updateComplete
    expect(lookup).toHaveBeenCalledWith('alice@example.social')
    expect(list).toHaveBeenCalledWith('42', { tab: 'replies', cursor: undefined })
    expect(cards(el).map((c) => c.dataset.statusId)).toEqual(['5', '4'])
    expect(el.shadowRoot!.querySelector<CaribouProfileHeader>('caribou-profile-header')!.account).toBe(ACCOUNT)
  })

  // The account's id belongs to the server that looked it up. The header
  // needs that host to tell when another session is active, whose server
  // would read the same id as a different account.
  it('hands the header the server that looked the account up, and keeps it after a session switch', async () => {
    const client = signIn()
    vi.spyOn(client, 'lookupAccount').mockResolvedValue(ACCOUNT)
    vi.spyOn(client, 'fetchAccountStatuses').mockResolvedValue(pageOf([]))
    const el = await mount({ handle: '@alice@example.social' })
    await flush()
    await el.updateComplete
    const header = el.shadowRoot!.querySelector<CaribouProfileHeader>('caribou-profile-header')!
    expect(header.instance).toBe('example.social')

    // `batch` holds the header's reaction back until the new client is stubbed.
    batch(() => {
      addUserSession({
        userKey: 'bob@two.example', server: 'two.example', token: 'TOKEN-2',
        vapidKey: '', account: { ...ACCOUNT, id: '77' }, createdAt: 2,
      } as unknown as UserSession)
      vi.spyOn(activeClient.value!, 'lookupAccount').mockRejectedValue(new Error('not found'))
    })
    await el.updateComplete
    expect(header.instance).toBe('example.social')
  })

  it('does not fetch when the server already sent the first page', async () => {
    const client = signIn()
    const lookup = vi.spyOn(client, 'lookupAccount')
    const list = vi.spyOn(client, 'fetchAccountStatuses')
    await mount({ initial: initialOf([STATUS], '210') })
    expect(lookup).not.toHaveBeenCalled()
    expect(list).not.toHaveBeenCalled()
  })
})

describe('<caribou-profile> — no posts, or a failed first page', () => {
  it.each([
    ['posts', 'No posts yet.'], ['replies', 'No posts or replies yet.'], ['media', 'No media yet.'],
  ] as const)('the %s tab of an account with none says so', async (tab, text) => {
    const el = await mount({ tab, initial: { ...initialOf([]), tab } })
    expect(emptyOf(el)).toBe(text)
    expect(retryOf(el)).toBeNull()
  })

  // Signed out, the last "Older posts" link can lead to an empty page of an
  // account that does have posts.
  it('an empty older page does not say the account has no posts', async () => {
    const el = await mount({ initial: { ...initialOf([]), older: true } })
    expect(emptyOf(el)).toBe('No older posts.')
  })

  it('says nothing while there are posts, or a page behind an empty one', async () => {
    expect(emptyOf(await mount({ initial: initialOf([STATUS]) }))).toBeNull()
    expect(emptyOf(await mount({ initial: initialOf([], 'tok:a') }))).toBeNull()
  })

  it('a failed first page shows the header, the error and Retry, never "no posts"', async () => {
    const client = signIn()
    vi.spyOn(client, 'lookupAccount').mockResolvedValue(ACCOUNT)
    const list = vi.spyOn(client, 'fetchAccountStatuses').mockRejectedValue(new Error('no answer'))
    const el = await mount({})
    expect(el.shadowRoot!.querySelector('caribou-profile-header')).not.toBeNull()
    expect(el.shadowRoot!.querySelector('[role="alert"]')!.textContent).toBe('no answer')
    expect(emptyOf(el)).toBeNull()

    list.mockResolvedValue(pageOf([STATUS]))
    retryOf(el)!.focus()
    retryOf(el)!.click()
    await flush()
    await el.updateComplete
    expect(cards(el)).toHaveLength(1)
    expect(retryOf(el)).toBeNull()
    expect(el.shadowRoot!.activeElement).toBe(el.shadowRoot!.querySelector('.posts ul'))
  })

  it('an error with no message still says something', async () => {
    const client = signIn()
    vi.spyOn(client, 'lookupAccount').mockResolvedValue(ACCOUNT)
    vi.spyOn(client, 'fetchAccountStatuses').mockRejectedValue(new Error(''))
    const el = await mount({})
    expect(el.shadowRoot!.querySelector('[role="alert"]')!.textContent).toBe("Couldn't load posts.")
  })
})

describe('<caribou-profile> — keyed list', () => {
  it('does not re-render the header when the tab changes and the account does not', async () => {
    const el = await mount({ initial: initialOf([STATUS]) })
    const header = el.shadowRoot!.querySelector<CaribouProfileHeader>('caribou-profile-header')!
    const render = vi.spyOn(header, 'render')
    el.tab = 'media'
    await el.updateComplete
    await flush()
    expect(el.shadowRoot!.querySelector('caribou-profile-tabs')!.getAttribute('tab')).toBe('media')
    expect(render).not.toHaveBeenCalled()
    expect(el.shadowRoot!.querySelector('caribou-profile-header')).toBe(header)
  })

  it('keeps the existing rows and cards when another page arrives', async () => {
    const el = await mount({ initial: initialOf([STATUS], '210') })
    const [card] = cards(el)
    const li = card!.parentElement
    const cardRender = vi.spyOn(card!, 'render')

    const older = status('209')
    cacheStatus(older)
    const store = (el as unknown as { store: ProfileStore }).store
    ;(store.statusIds as Signal<string[]>).value = ['210', '209']
    await el.updateComplete

    const after = cards(el)
    expect(after.map((c) => c.dataset.statusId)).toEqual(['210', '209'])
    expect(after[0]).toBe(card)
    expect(after[0]!.parentElement).toBe(li)
    expect(cardRender).not.toHaveBeenCalled()
  })

  // Every write to the shared status cache hands the store a new array of
  // the same statuses. That must not re-render the profile.
  it('does not re-render when the status cache changes for another list', async () => {
    const el = await mount({ initial: initialOf([STATUS]) })
    const render = vi.spyOn(el, 'render')
    cacheStatus(status('999'))
    await el.updateComplete
    await flush()
    expect(render).not.toHaveBeenCalled()
  })
})

describe('<caribou-profile> — pagination', () => {
  type IoCallback = (entries: Partial<IntersectionObserverEntry>[]) => void
  interface FakeObserver { callback: IoCallback; targets: Element[]; observeCalls: number }

  function stubIntersectionObserver(): FakeObserver[] {
    const observers: FakeObserver[] = []
    vi.stubGlobal('IntersectionObserver', class {
      private record: FakeObserver
      constructor(callback: IoCallback) {
        this.record = { callback, targets: [], observeCalls: 0 }
        observers.push(this.record)
      }
      observe(el: Element) { this.record.targets.push(el); this.record.observeCalls += 1 }
      disconnect() { this.record.targets = [] }
    })
    return observers
  }

  // The observer that watches the link right now, if there is one.
  function watching(observers: FakeObserver[], link: Element | null): FakeObserver | undefined {
    return observers.find((o) => link !== null && o.targets.includes(link))
  }

  function clickIsPrevented(link: Element): boolean {
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    link.dispatchEvent(click)
    return click.defaultPrevented
  }

  const sentinelOf = (el: CaribouProfile) => el.shadowRoot!.querySelector<HTMLAnchorElement>('a[data-sentinel]')

  afterEach(() => { vi.unstubAllGlobals() })

  it('renders "Older posts" as a real link to the next page', async () => {
    const el = await mount({ tab: 'replies', initial: { ...initialOf([STATUS, status('209')], '209'), tab: 'replies' } })
    const next = el.shadowRoot!.querySelector<HTMLAnchorElement>('a[rel="next"][data-sentinel]')!
    expect(next.textContent).toBe('Older posts →')
    expect(next.getAttribute('href')).toBe('/@alice@example.social?tab=replies&max_id=209')
  })

  it('keeps the tabs and the next-page link on /@me for the own profile', async () => {
    const el = document.createElement('caribou-profile') as CaribouProfile
    el.handle = 'alice@example.social'
    el.linkHandle = 'me'
    el.initial = initialOf([STATUS], '210')
    document.body.appendChild(el)
    await flush()
    await el.updateComplete
    expect(el.shadowRoot!.querySelector('caribou-profile-tabs')!.getAttribute('handle')).toBe('me')
    expect(el.shadowRoot!.querySelector('a[rel="next"]')!.getAttribute('href')).toBe('/@me?tab=posts&max_id=210')
  })

  // Some non-Mastodon bridges mint ids with `/`, `:` or `&` in them.
  it('encodes the status id in the next-page link', async () => {
    const el = await mount({ initial: initialOf([status('odd:id/1&x')], 'odd:id/1&x') })
    expect(el.shadowRoot!.querySelector('a[rel="next"]')!.getAttribute('href'))
      .toBe('/@alice@example.social?tab=posts&max_id=odd%3Aid%2F1%26x')
  })

  it('renders no "Older posts" link when the server found no next page', async () => {
    const el = await mount({ initial: initialOf([STATUS], null) })
    expect(el.shadowRoot!.querySelector('a[rel="next"]')).toBeNull()
  })

  it('signed in: loads the next page when the link scrolls into view, then moves the link on', async () => {
    const observers = stubIntersectionObserver()
    const client = signIn()
    const list = vi.spyOn(client, 'fetchAccountStatuses').mockResolvedValue(pageOf([status('209'), status('208')]))
    const el = await mount({ initial: initialOf([STATUS], '210') })
    const next = sentinelOf(el)!
    const observer = watching(observers, next)!
    expect(observer).toBeDefined()
    // In-place paging owns the link; a click must not also load a new page.
    expect(clickIsPrevented(next)).toBe(true)

    observer.callback([{ isIntersecting: true, target: next }])
    await flush()
    await el.updateComplete

    expect(list).toHaveBeenCalledWith('42', { tab: 'posts', cursor: '210' })
    expect(cards(el).map((c) => c.dataset.statusId)).toEqual(['210', '209', '208'])
    expect(sentinelOf(el)).toBe(next)
    expect(next.getAttribute('href')).toBe('/@alice@example.social?tab=posts&max_id=208')
  })

  // Spec section 11: a profile pages only through a client on its own
  // network. A Mastodon client would ask its server for a DID's posts.
  it('a Mastodon reader on a Bluesky profile: the link stays a plain link and no page is asked for', async () => {
    const BSKY = {
      ...ACCOUNT, id: 'did:plc:bob', acct: 'bob.example.com',
      bluesky: { did: 'did:plc:bob', handleInvalid: false },
    } as unknown as Account
    const observers = stubIntersectionObserver()
    const client = signIn()
    const list = vi.spyOn(client, 'fetchAccountStatuses')
    const el = await mount({ handle: 'bob.example.com', initial: { ...initialOf([STATUS], 'opaque'), account: BSKY } })
    const next = sentinelOf(el)!
    expect(next).not.toBeNull()
    expect(watching(observers, next)).toBeUndefined()
    expect(clickIsPrevented(next)).toBe(false)
    for (const o of observers) o.callback([{ isIntersecting: true, target: next }])
    await flush()
    expect(list).not.toHaveBeenCalled()
  })

  // Seam 5: three pages whose cursors are not post ids. The first comes from
  // the server; the store asks for the next two by the cursor each page
  // named, and the link follows the cursor, never the last post.
  it('signed in: pages by the opaque cursor each page named', async () => {
    const observers = stubIntersectionObserver()
    const client = signIn()
    const pages: Record<string, TimelinePage> = {
      'tok:a': Object.assign([status('209'), status('208')], { nextCursor: 'tok:b' }),
      'tok:b': Object.assign([status('207')], { nextCursor: null }),
    }
    const list = vi.spyOn(client, 'fetchAccountStatuses')
      .mockImplementation(async (_id, params) => pages[params.cursor ?? '']!)
    const el = await mount({ initial: initialOf([STATUS], 'tok:a') })
    const next = sentinelOf(el)!
    // The hydrating render writes the link the server wrote.
    expect(next.getAttribute('href')).toBe('/@alice@example.social?tab=posts&max_id=tok%3Aa')
    const observer = watching(observers, next)!

    observer.callback([{ isIntersecting: true, target: next }])
    await flush()
    await el.updateComplete
    expect(next.getAttribute('href')).toBe('/@alice@example.social?tab=posts&max_id=tok%3Ab')

    observer.callback([{ isIntersecting: true, target: next }])
    await flush()
    await el.updateComplete
    expect(list.mock.calls.map((c) => c[1].cursor)).toEqual(['tok:a', 'tok:b'])
    expect(cards(el).map((c) => c.dataset.statusId)).toEqual(['210', '209', '208', '207'])
    // The last page named no cursor: the profile ends.
    expect(sentinelOf(el)).toBeNull()
  })

  // An observer reports a target only when its state changes. A short page
  // can leave the link in view, so the element asks for a fresh report.
  it('signed in: observes the link again after each page', async () => {
    const observers = stubIntersectionObserver()
    const client = signIn()
    vi.spyOn(client, 'fetchAccountStatuses').mockResolvedValue(pageOf([status('209')]))
    const el = await mount({ initial: initialOf([STATUS], '210') })
    const next = sentinelOf(el)!
    const observer = watching(observers, next)!
    expect(observer.observeCalls).toBe(1)
    observer.callback([{ isIntersecting: true, target: next }])
    await flush()
    await el.updateComplete
    expect(observer.observeCalls).toBe(2)
    expect(observer.targets).toEqual([next])
  })

  // The error and its Retry take the link's place, so no fresh report can
  // retry the failing request without end.
  it('signed in: a failed older page shows the error and Retry below the posts, and asks once', async () => {
    const observers = stubIntersectionObserver()
    const client = signIn()
    const list = vi.spyOn(client, 'fetchAccountStatuses').mockRejectedValue(new Error('no answer'))
    const el = await mount({ initial: initialOf([STATUS], '210') })
    const next = sentinelOf(el)!
    watching(observers, next)!.callback([{ isIntersecting: true, target: next }])
    await flush()
    await el.updateComplete
    expect(list).toHaveBeenCalledTimes(1)
    expect(sentinelOf(el)).toBeNull()
    expect(observers.every((o) => o.targets.length === 0)).toBe(true)
    expect(cards(el)).toHaveLength(1)
    const failed = el.shadowRoot!.querySelector('ul + .posts-failed')!
    expect(failed.querySelector('[role="alert"]')!.textContent).toBe('no answer')
    expect(retryOf(el)!.textContent!.trim()).toBe('Retry')
  })

  it('signed in: Retry of an older page keeps its place, then moves focus to the first new post', async () => {
    const observers = stubIntersectionObserver()
    const client = signIn()
    const list = vi.spyOn(client, 'fetchAccountStatuses').mockRejectedValue(new Error('no answer'))
    const el = await mount({ initial: initialOf([STATUS], '210') })
    const next = sentinelOf(el)!
    watching(observers, next)!.callback([{ isIntersecting: true, target: next }])
    await flush()
    await el.updateComplete

    // Fails again: the same button, still focused, and the alert text comes
    // back so that a screen reader says it again.
    const button = retryOf(el)!
    button.focus()
    button.click()
    await el.updateComplete
    expect(button.loading).toBe(true)
    expect(el.shadowRoot!.querySelector('[role="alert"]')!.textContent).toBe('')
    await flush()
    await el.updateComplete
    expect(retryOf(el)).toBe(button)
    expect(button.loading).toBe(false)
    expect(el.shadowRoot!.activeElement).toBe(button)
    expect(el.shadowRoot!.querySelector('[role="alert"]')!.textContent).toBe('no answer')

    list.mockResolvedValue(pageOf([status('209')]))
    button.click()
    await flush()
    await el.updateComplete
    expect(list.mock.calls.map((c) => c[1].cursor)).toEqual(['210', '210', '210'])
    expect(cards(el).map((c) => c.dataset.statusId)).toEqual(['210', '209'])
    expect(retryOf(el)).toBeNull()
    expect(el.shadowRoot!.activeElement).toBe(el.shadowRoot!.querySelectorAll('ul > li')[1])
    // Paging goes on: the link is back, and watched.
    expect(watching(observers, sentinelOf(el))).toBeDefined()
  })

  it('a failed older page is a plain link again once the reader cannot page in place', async () => {
    const observers = stubIntersectionObserver()
    const client = signIn()
    vi.spyOn(client, 'fetchAccountStatuses').mockRejectedValue(new Error('no answer'))
    const el = await mount({ initial: initialOf([STATUS], '210') })
    const next = sentinelOf(el)!
    watching(observers, next)!.callback([{ isIntersecting: true, target: next }])
    await flush()
    activeUserKey.value = null
    await el.updateComplete
    expect(retryOf(el)).toBeNull()
    expect(sentinelOf(el)!.getAttribute('href')).toBe('/@alice@example.social?tab=posts&max_id=210')
    expect(clickIsPrevented(sentinelOf(el)!)).toBe(false)
  })

  it('signed in: does not start a second load while one is running', async () => {
    const observers = stubIntersectionObserver()
    const client = signIn()
    const list = vi.spyOn(client, 'fetchAccountStatuses').mockResolvedValue(pageOf([status('209')]))
    const el = await mount({ initial: initialOf([STATUS], '210') })
    const next = sentinelOf(el)!
    const observer = watching(observers, next)!
    observer.callback([{ isIntersecting: true, target: next }])
    observer.callback([{ isIntersecting: true, target: next }])
    await flush()
    expect(list).toHaveBeenCalledTimes(1)
  })

  it('signed in: removes the link when the next page is empty', async () => {
    const observers = stubIntersectionObserver()
    const client = signIn()
    vi.spyOn(client, 'fetchAccountStatuses').mockResolvedValue(pageOf([]))
    const el = await mount({ initial: initialOf([STATUS], '210') })
    const next = sentinelOf(el)!
    watching(observers, next)!.callback([{ isIntersecting: true, target: next }])
    await flush()
    await el.updateComplete
    expect(sentinelOf(el)).toBeNull()
    expect(observers.every((o) => o.targets.length === 0)).toBe(true)
  })

  it('signed in: ignores a report that the link is out of view', async () => {
    const observers = stubIntersectionObserver()
    const client = signIn()
    const list = vi.spyOn(client, 'fetchAccountStatuses')
    const el = await mount({ initial: initialOf([STATUS], '210') })
    const next = sentinelOf(el)!
    watching(observers, next)!.callback([{ isIntersecting: false, target: next }])
    await flush()
    expect(list).not.toHaveBeenCalled()
  })

  it('stops observing when it leaves the document', async () => {
    const observers = stubIntersectionObserver()
    signIn()
    const el = await mount({ initial: initialOf([STATUS], '210') })
    expect(watching(observers, sentinelOf(el))).toBeDefined()
    el.remove()
    expect(observers.every((o) => o.targets.length === 0)).toBe(true)
  })

  // A reader with no session still has JavaScript. A store with no client
  // fetches nothing and reports the end of the list, so taking the link over
  // would remove the only way to older posts.
  it('no session: keeps "Older posts" a plain link to the next server page', async () => {
    const observers = stubIntersectionObserver()
    const el = await mount({ initial: initialOf([STATUS], '210') })
    const next = sentinelOf(el)!
    // Whatever watches the link gets told it is in view.
    for (const o of observers) o.callback([{ isIntersecting: true, target: next }])
    await flush()
    await el.updateComplete

    expect(sentinelOf(el)).toBe(next)
    expect(next.getAttribute('href')).toBe('/@alice@example.social?tab=posts&max_id=210')
    expect(cards(el).map((c) => c.dataset.statusId)).toEqual(['210'])
    expect(watching(observers, next)).toBeUndefined()
    expect(clickIsPrevented(next)).toBe(false)
  })

  // The server fetched the page from `instance`, and its account and status
  // ids belong to that host. A client on another host would page a different
  // account — or a 404 — so the link must stay a link to the next server page.
  it('signed in on another instance: keeps "Older posts" a plain link', async () => {
    const observers = stubIntersectionObserver()
    const client = signIn()
    const list = vi.spyOn(client, 'fetchAccountStatuses')
    // The header looks the account up on the reader's server for its follow
    // button; keep that off the network.
    vi.spyOn(client, 'lookupAccount').mockRejectedValue(new Error('not found'))
    const el = await mount({ instance: 'other.host', initial: initialOf([STATUS], '210') })
    const next = sentinelOf(el)!
    for (const o of observers) o.callback([{ isIntersecting: true, target: next }])
    await flush()
    await el.updateComplete

    expect(watching(observers, next)).toBeUndefined()
    expect(clickIsPrevented(next)).toBe(false)
    expect(list).not.toHaveBeenCalled()
    expect(sentinelOf(el)).toBe(next)
    expect(next.getAttribute('href')).toBe('/@alice@example.social?tab=posts&max_id=210')
  })

  it('signed in on the same instance: pages in place, whatever the case of the host', async () => {
    const observers = stubIntersectionObserver()
    const client = signIn()
    const list = vi.spyOn(client, 'fetchAccountStatuses').mockResolvedValue(pageOf([status('209')]))
    const el = await mount({ instance: 'Example.Social', initial: initialOf([STATUS], '210') })
    const next = sentinelOf(el)!
    const observer = watching(observers, next)!
    expect(observer).toBeDefined()
    expect(clickIsPrevented(next)).toBe(true)
    observer.callback([{ isIntersecting: true, target: next }])
    await flush()
    await el.updateComplete
    expect(list).toHaveBeenCalledWith('42', { tab: 'posts', cursor: '210' })
    expect(cards(el).map((c) => c.dataset.statusId)).toEqual(['210', '209'])
  })

  // On /@me the page sets no instance: the account was looked up through the
  // signed-in client, so its ids are the client's own.
  it('signed in, no instance given: pages in place', async () => {
    const observers = stubIntersectionObserver()
    const client = signIn()
    vi.spyOn(client, 'fetchAccountStatuses').mockResolvedValue(pageOf([]))
    const el = await mount({ initial: initialOf([STATUS], '210') })
    expect(el.instance).toBe('')
    const next = sentinelOf(el)!
    expect(watching(observers, next)).toBeDefined()
    expect(clickIsPrevented(next)).toBe(true)
  })

  // /@me: the account was looked up by a session on example.social, so its
  // id means nothing to a session on another server. After a switch the
  // link must go back to being a plain link, never page that id in place.
  it('/@me: hands the link back after a switch to a session on another server', async () => {
    const observers = stubIntersectionObserver()
    const client = signIn()
    vi.spyOn(client, 'lookupAccount').mockResolvedValue(ACCOUNT)
    vi.spyOn(client, 'fetchAccountStatuses').mockResolvedValue(pageOf([STATUS]))
    const el = await mount({ handle: '@alice@example.social' })
    await flush()
    await el.updateComplete
    const next = sentinelOf(el)!
    expect(watching(observers, next)).toBeDefined()

    const list = batch(() => {
      addUserSession({
        userKey: 'bob@two.example', server: 'two.example', token: 'TOKEN-2',
        vapidKey: '', account: { ...ACCOUNT, id: '77' }, createdAt: 2,
      } as unknown as UserSession)
      vi.spyOn(activeClient.value!, 'lookupAccount').mockRejectedValue(new Error('not found'))
      return vi.spyOn(activeClient.value!, 'fetchAccountStatuses').mockResolvedValue(pageOf([]))
    })
    await el.updateComplete
    for (const o of observers) o.callback([{ isIntersecting: true, target: next }])
    await flush()
    await el.updateComplete
    expect(watching(observers, next)).toBeUndefined()
    expect(clickIsPrevented(next)).toBe(false)
    expect(list).not.toHaveBeenCalled()
  })

  it('hands the link back when the instance changes to another host', async () => {
    const observers = stubIntersectionObserver()
    // The header looks the account up on the reader's server once the
    // instance differs; keep that off the network.
    vi.spyOn(signIn(), 'lookupAccount').mockRejectedValue(new Error('not found'))
    const el = await mount({ initial: initialOf([STATUS], '210') })
    const next = sentinelOf(el)!
    expect(watching(observers, next)).toBeDefined()

    el.instance = 'other.host'
    await el.updateComplete
    expect(watching(observers, next)).toBeUndefined()
    expect(clickIsPrevented(next)).toBe(false)
    expect(sentinelOf(el)).toBe(next)
  })

  it('takes the link over on sign-in and hands it back on sign-out', async () => {
    const observers = stubIntersectionObserver()
    const el = await mount({ initial: initialOf([STATUS], '210') })
    const next = sentinelOf(el)!
    expect(watching(observers, next)).toBeUndefined()

    signIn()
    await el.updateComplete
    expect(watching(observers, next)).toBeDefined()
    expect(clickIsPrevented(next)).toBe(true)

    activeUserKey.value = null
    await el.updateComplete
    expect(watching(observers, next)).toBeUndefined()
    expect(clickIsPrevented(next)).toBe(false)
    expect(sentinelOf(el)).toBe(next)
  })
})

it('a profile from another server keeps its posts out of the shared cache, and shows their fresh copies', async () => {
  signIn()
  cacheStatus({ ...status('210'), content: '<p>mine</p>' })
  const el = await mount({ instance: 'other.example', initial: initialOf([status('210')], '210') })
  expect(cards(el)[0]!.status!.content).toBe('<p>post 210</p>')
  expect(statusCache.value.get('210')!.content).toBe('<p>mine</p>')
  el.initial = initialOf([{ ...status('210'), content: '<p>newer</p>' }], '210')
  await flush()
  await el.updateComplete
  expect(cards(el)[0]!.status!.content).toBe('<p>newer</p>')
  expect(statusCache.value.get('210')!.content).toBe('<p>mine</p>')
})
