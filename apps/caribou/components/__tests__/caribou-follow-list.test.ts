import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as MastodonClient from '@beatzball/caribou-mastodon-client'
import { CaribouError, type Account, type AccountPage } from '@beatzball/caribou-mastodon-client'
import type { CaribouFollowList as El } from '../caribou-follow-list.js'
import {
  activeClient, activeUserKey, addUserSession, relationshipCache, users, type UserSession,
} from '@beatzball/caribou-state'

const fetchFollowsPublic = vi.hoisted(() => vi.fn())
const lookupAccountPublic = vi.hoisted(() => vi.fn())
vi.mock('@beatzball/caribou-mastodon-client', async (orig) => ({
  ...(await orig<typeof MastodonClient>()), fetchFollowsPublic, lookupAccountPublic,
}))
const publicFollows = vi.hoisted(() => vi.fn())
vi.mock('../_bluesky-public.js', () => ({ publicFollows }))

await import('../caribou-follow-list.js')

const account = (id: string, acct: string, over: Partial<Account> = {}) => ({
  id, acct, username: acct.split('@')[0], displayName: acct.toUpperCase(), avatar: '', avatarStatic: '',
  url: `https://other.social/@${acct.split('@')[0]}`, followersCount: 3, followingCount: 0, ...over,
}) as unknown as Account
const page = (accounts: Account[], nextCursor: string | null = null): AccountPage => Object.assign(accounts, { nextCursor })
const flush = () => new Promise<void>((r) => setTimeout(r, 0))

async function mount(props: Partial<Pick<El, 'handle' | 'kind' | 'instance' | 'appview'>> = {}): Promise<El> {
  const el = document.createElement('caribou-follow-list')
  Object.assign(el, { handle: 'bob@other.social', instance: 'other.social', ...props })
  document.body.appendChild(el)
  await settle(el)
  return el
}
async function settle(el: El) {
  await el.updateComplete
  await flush()
  await flush()
  await el.updateComplete
}

function signIn() {
  addUserSession({
    userKey: 'me@home.social', server: 'home.social', token: 'TOKEN', vapidKey: '',
    account: { id: '1', acct: 'me' }, createdAt: 1,
  } as unknown as UserSession)
  const client = activeClient.value!
  vi.spyOn(client, 'fetchRelationships').mockResolvedValue([])
  return client
}

const root = (el: El) => el.shadowRoot!
const text = (el: El) => root(el).querySelector('.list')!.textContent!.replace(/\s+/g, ' ').trim()
const accts = (el: El) => [...root(el).querySelectorAll('.account .acct')].map((n) => n.textContent)
const more = (el: El) => root(el).querySelector<HTMLElement>('caribou-button.more')
const label = (el: El) => root(el).querySelector('caribou-auth-required')?.getAttribute('label') ?? null

beforeEach(() => {
  lookupAccountPublic.mockResolvedValue(account('7', 'bob'))
  fetchFollowsPublic.mockResolvedValue(page([account('8', 'carol'), account('9', 'dan@far.social'), account('10', 'eve')]))
})
afterEach(() => {
  document.body.replaceChildren()
  activeUserKey.value = null
  users.value = new Map()
  relationshipCache.value = new Map()
  localStorage.clear()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

describe('signed out, a Mastodon account', () => {
  it('reads the list from the account\'s server and shows rows with no Follow button', async () => {
    const el = await mount()
    expect(lookupAccountPublic).toHaveBeenCalledWith('other.social', 'bob@other.social')
    expect(fetchFollowsPublic).toHaveBeenCalledWith('other.social', '7', 'followers', { limit: 40 })
    expect(accts(el)).toEqual(['@carol@other.social', '@dan@far.social', '@eve@other.social'])
    expect(root(el).querySelector('caribou-button')).toBeNull()
    expect(root(el).querySelector('h1')!.textContent).toBe('Followers')
    expect(root(el).querySelector('header a')!.textContent).toBe('Back to BOB')
    expect([...root(el).querySelectorAll('caribou-tabs a')].map((a) => [a.getAttribute('href'), a.getAttribute('aria-current')]))
      .toEqual([['/@bob@other.social/followers', 'page'], ['/@bob@other.social/following', null]])
  })

  it('an empty list with a count is private, not "no followers"', async () => {
    fetchFollowsPublic.mockResolvedValue(page([]))
    expect(text(await mount())).toBe('This list is not available here. The account may keep it private.')
    expect(text(await mount({ kind: 'following' }))).toBe('Not following anyone yet.')
  })

  it.each([new CaribouError('unauthorized', 'no', { status: 401 }), new CaribouError('unknown', 'no', { status: 403 })])(
    'a server that refuses: says to sign in ($status)', async (err) => {
      lookupAccountPublic.mockRejectedValue(err)
      expect(label(await mount())).toContain('only to signed-in readers')
    })

  it('no server known, or /@me: says to sign in, and asks nobody', async () => {
    expect(label(await mount({ handle: 'bob', instance: '' }))).not.toBeNull()
    expect(label(await mount({ handle: 'me' }))).not.toBeNull()
    expect(lookupAccountPublic).not.toHaveBeenCalled()
  })

  it('a failure offers Retry, and focus stays in the list', async () => {
    lookupAccountPublic.mockRejectedValueOnce(new Error('down'))
    const el = await mount()
    expect(root(el).querySelector('[role="alert"]')!.textContent).toContain("Couldn't load this list.")
    const retry = root(el).querySelector<HTMLElement>('[data-action="retry"]')!
    retry.focus()
    retry.click()
    await settle(el)
    expect(accts(el)).toHaveLength(3)
    expect(root(el).activeElement).toBe(root(el).querySelector('.list'))
  })
})

describe('signed in', () => {
  it('reads through the reader\'s own server, and never asks another one', async () => {
    const client = signIn()
    const lookup = vi.spyOn(client, 'lookupAccount').mockResolvedValue(account('h7', 'bob@other.social'))
    vi.spyOn(client, 'fetchFollows').mockResolvedValue(page([account('h8', 'carol@other.social')]))
    const el = await mount()
    expect(lookup).toHaveBeenCalledWith('bob@other.social')
    expect(client.fetchFollows).toHaveBeenCalledWith('h7', 'followers', { limit: 40 })
    expect(client.fetchRelationships).toHaveBeenCalledWith(['h8'])
    expect(fetchFollowsPublic).not.toHaveBeenCalled()
    // One of three: the reader's server does not know the others.
    expect(text(el)).toContain('home.social does not know everyone on this list.')
    expect(root(el).querySelector('.notice a')!.getAttribute('href')).toBe('https://other.social/@bob')
  })

  it('a bare name is looked up on the server the address was read with', async () => {
    const lookup = vi.spyOn(signIn(), 'lookupAccount').mockRejectedValue(new Error('stop'))
    await mount({ handle: 'bob' })
    expect(lookup).toHaveBeenCalledWith('bob@other.social')
  })

  it('More people adds the next page in place, once each, and moves focus to the first new row', async () => {
    const client = signIn()
    vi.spyOn(client, 'lookupAccount').mockResolvedValue(account('7', 'bob'))
    const list = vi.spyOn(client, 'fetchFollows')
      .mockResolvedValueOnce(page([account('8', 'carol')], '300'))
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce(page([account('8', 'carol'), account('9', 'dan')]))
    const el = await mount()
    expect(more(el)!.textContent).toBe('More people')
    more(el)!.focus()
    more(el)!.click()
    await settle(el)
    expect(accts(el)).toHaveLength(1)
    expect(root(el).querySelector('[role="alert"]')!.textContent).toBe('Could not load more.')
    expect(more(el)!.textContent).toBe('Retry')
    more(el)!.click()
    await settle(el)
    expect(list.mock.calls.map((c) => c[2]?.cursor)).toEqual([undefined, '300', '300'])
    expect(accts(el)).toEqual(['@carol@home.social', '@dan@home.social'])
    expect(more(el)).toBeNull()
    expect(root(el).activeElement).toBe(root(el).querySelectorAll('li')[1])
  })

  it('drops an answer that comes after the reader signed out', async () => {
    const client = signIn()
    vi.spyOn(client, 'lookupAccount').mockResolvedValue(account('h7', 'bob@other.social'))
    let answer!: (p: AccountPage) => void
    vi.spyOn(client, 'fetchFollows').mockReturnValue(new Promise((r) => { answer = r }))
    const el = await mount()
    activeUserKey.value = null
    await settle(el)
    answer(page([account('h8', 'private@home.social')]))
    await settle(el)
    expect(accts(el)).toEqual(['@carol@other.social', '@dan@far.social', '@eve@other.social'])
  })
})

describe('a Bluesky account, for a reader with no Bluesky account', () => {
  const bsky = (handle: string) => account(`did:plc:${handle}`, handle, {
    bluesky: { did: `did:plc:${handle}`, handleInvalid: false, labels: [] },
  } as unknown as Partial<Account>)
  const at = { handle: 'bob.example.com', instance: '', appview: 'https://appview.test' }

  it('asks the public AppView; a row with no decision stays covered', async () => {
    signIn()
    publicFollows.mockResolvedValue({ kind: 'ok', account: bsky('bob.example.com'), accounts: [bsky('carol.example.com')], hidden: 1, nextCursor: null })
    const el = await mount(at)
    expect(publicFollows).toHaveBeenCalledWith('https://appview.test', 'bob.example.com', 'followers', { cursor: undefined })
    expect(root(el).querySelectorAll('li.covered')).toHaveLength(1)
    expect(text(el)).not.toMatch(/carol/i)
    expect(root(el).querySelector('li a')).toBeNull()
    expect(text(el)).toContain('Some accounts are shown only to signed-in readers.')
    // The account's own name is covered too.
    expect(root(el).querySelector('header a')!.textContent).toBe('Back to the profile')
  })

  it('a hidden account shows the notice only', async () => {
    publicFollows.mockResolvedValue({ kind: 'hidden' })
    expect(text(await mount(at))).toBe('This account asked to be seen only by signed-in readers.')
  })
})
