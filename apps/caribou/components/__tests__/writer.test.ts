import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Account, AccountAbout, Relationship, Status } from '@beatzball/caribou-mastodon-client'
import { activeClient, activeUserKey, addUserSession, clearKeptAlive, relationshipCache, users, type UserSession } from '@beatzball/caribou-state'
import '../caribou-writer.js'
import { WAIT_MS, type CaribouWriter } from '../caribou-writer.js'
import '../caribou-app-shell.js'
import '../caribou-status-card.js'
import { conversationLink } from '../_conversation.js'
import type { CaribouStatusCard } from '../caribou-status-card.js'

const who = (id: string, name = id.toUpperCase()) => ({
  id, username: id, acct: id, displayName: name, avatar: '', avatarStatic: '', url: `https://example.social/@${id}`,
  note: `<p>bio of ${id}<img src=x onerror=alert(1)></p>`,
}) as unknown as Account
const post = (id: string, by: Account) => ({ id, content: `<p>${id}</p>`, account: by, createdAt: '2026-04-28T12:00:00Z', inReplyToId: null }) as unknown as Status
const rel = (id: string, over: object = {}) => ({ id, following: true, followedBy: true, muting: false, blocking: false, ...over }) as Relationship
const about = (...names: string[]): AccountAbout => ({ account: null, known: { accounts: names.map((n) => who(n, n)), total: names.length } })

describe('<caribou-writer>', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => {
    document.body.replaceChildren()
    vi.useRealTimers()
    vi.restoreAllMocks()
    clearKeptAlive()
    relationshipCache.value = new Map()
    activeUserKey.value = null
    users.value = new Map()
    localStorage.clear()
  })

  function signIn(name = 'me', server = 'example.social') {
    addUserSession({ userKey: `${name}@${server}`, server, token: 'T', vapidKey: '', account: who(name), createdAt: 1 } as unknown as UserSession)
    const client = activeClient.value!
    return {
      fetchAbout: vi.spyOn(client, 'fetchAbout').mockImplementation(async () => about('Bob', 'Carol', 'Dan')),
      fetchRelationships: vi.spyOn(client, 'fetchRelationships').mockImplementation(async (ids) => ids.map((id) => rel(id))),
    }
  }
  async function mount(status: Status) {
    const el = document.createElement('caribou-writer') as CaribouWriter
    Object.assign(el, { status, instance: 'example.social' })
    document.body.append(el)
    await el.updateComplete
    const text = (sel: string) => el.shadowRoot!.querySelector(sel)?.textContent ?? null
    const show = async (s: Status) => { el.status = s; await el.updateComplete }
    return { el, text, show }
  }
  const wait = async (ms = WAIT_MS) => { await vi.advanceTimersByTimeAsync(ms) }

  it('waits, then says who follows whom, and cleans the bio', async () => {
    const { fetchAbout, fetchRelationships } = signIn()
    const t = await mount(post('1', who('a')))
    expect(t.text('.name')).toBe('A')
    expect(t.el.shadowRoot!.querySelector('.bio [onerror]')).toBeNull()
    await wait(WAIT_MS - 1)
    expect(fetchAbout).not.toHaveBeenCalled()
    await wait(1)
    expect(fetchRelationships).toHaveBeenCalledWith(['a'])
    expect(t.text('.follow')).toBe('You follow each other.')
    expect(t.text('.known')).toBe('Followed by Bob, Carol and 1 other you follow.')
  })

  it('shows the follow when it was made before it had a post', async () => {
    signIn()
    const el = document.createElement('caribou-writer') as CaribouWriter
    document.body.append(el)
    await el.updateComplete
    el.status = post('1', who('a'))
    await el.updateComplete
    await wait()
    expect(el.shadowRoot!.querySelector('.follow')?.textContent).toBe('You follow each other.')
    expect(el.shadowRoot!.querySelector('.acct')?.textContent).toBe('@a@example.social')
  })

  it('asks only for the writer the reader stops on, and once for each', async () => {
    const { fetchAbout } = signIn()
    const t = await mount(post('1', who('a')))
    await wait(100)
    await t.show(post('2', who('b')))
    await wait(100)
    await t.show(post('3', who('c')))
    await wait()
    expect(fetchAbout.mock.calls).toEqual([['c']])
    await t.show(post('2', who('b'))); await wait()
    await t.show(post('4', who('c'))); await wait()
    expect(fetchAbout.mock.calls).toEqual([['c'], ['b']])
    expect(t.text('.known')).not.toBeNull()
  })

  it('drops an answer that comes after another choice', async () => {
    const { fetchAbout } = signIn()
    let late!: (a: AccountAbout) => void
    fetchAbout.mockReturnValueOnce(new Promise((r) => { late = r }))
    const t = await mount(post('1', who('a')))
    await wait()
    fetchAbout.mockResolvedValue(about('Zoe'))
    await t.show(post('2', who('b')))
    late(about('Wrong'))
    await wait()
    expect(t.text('.known')).toBe('Followed by Zoe, who you follow.')
  })

  it('an account change drops the answer and asks as the new reader', async () => {
    const first = signIn()
    let late!: (a: AccountAbout) => void
    first.fetchAbout.mockReturnValueOnce(new Promise((r) => { late = r }))
    const t = await mount(post('1', who('a')))
    await wait()
    const second = signIn('other')
    second.fetchAbout.mockResolvedValue(about('Zoe'))
    late(about('Wrong'))
    await wait()
    expect(second.fetchAbout).toHaveBeenCalledTimes(1)
    expect(t.text('.known')).toBe('Followed by Zoe, who you follow.')
  })

  it('asks nothing when signed out, on another server, or about the reader', async () => {
    const out = await mount(post('1', who('a')))
    await wait()
    expect(out.text('.name')).toBe('A')
    expect(out.text('.follow')).toBeNull()
    document.body.replaceChildren()
    const far = signIn('me', 'other.example')
    await mount(post('1', who('a'))); await wait()
    expect(far.fetchAbout).not.toHaveBeenCalled()
    document.body.replaceChildren()
    const { fetchAbout } = signIn()
    const own = await mount(post('1', who('me'))); await wait()
    expect(fetchAbout).not.toHaveBeenCalled()
    expect(own.text('.line')).toBe('This is you.')
  })

  it('says so when the follow cannot be read', async () => {
    const { fetchAbout, fetchRelationships } = signIn()
    fetchAbout.mockRejectedValue(new Error('404'))
    fetchRelationships.mockRejectedValue(new Error('500'))
    const t = await mount(post('1', who('a')))
    await wait()
    expect(t.text('.follow')).toBe('Caribou could not read if you follow them.')
    expect(t.text('.known')).toBeNull()
  })
})

describe('choosing a post', () => {
  afterEach(() => document.body.replaceChildren())
  const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)) }

  it('a click on the edge chooses the post; a click on its text does not', async () => {
    const shell = document.createElement('caribou-app-shell')
    const cards = ['1', '2'].map((id) => Object.assign(document.createElement('caribou-status-card') as CaribouStatusCard, { status: post(id, who(id)) }))
    shell.append(...cards)
    document.body.append(shell)
    await flush()
    const chosen = () => conversationLink(shell)!.post.value?.status.id ?? null
    const click = (c: CaribouStatusCard, sel: string) => c.shadowRoot!.querySelector<HTMLElement>(sel)!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    click(cards[0]!, 'header')
    expect(chosen()).toBeNull()
    click(cards[0]!, '.row')
    expect(chosen()).toBe('1')
    click(cards[1]!, '.row')
    expect(chosen()).toBe('2')
    expect(cards.map((c) => c.hasAttribute('data-chosen'))).toEqual([false, true])
  })
})
