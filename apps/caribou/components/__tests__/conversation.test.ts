import { afterEach, describe, expect, it, vi } from 'vitest'
import { CaribouError, type Status } from '@beatzball/caribou-mastodon-client'
import {
  activeClient, activeUserKey, addUserSession, clearKeptAlive, READER_READ_MS, users, type UserSession,
} from '@beatzball/caribou-state'
import { conversationLink, conversationOf } from '../_conversation.js'
import '../caribou-app-shell.js'
import '../caribou-thread.js'
import '../caribou-conversation.js'
import type { CaribouThread, ThreadInitial } from '../caribou-thread.js'
import type { CaribouConversation } from '../caribou-conversation.js'
import type { CaribouStatusCard } from '../caribou-status-card.js'

const who = (id: string, host = 'example.social') => ({
  id, username: id, acct: id, displayName: id.toUpperCase(), avatar: `https://${host}/${id}.png`, avatarStatic: '', url: `https://${host}/@${id}`,
})
const post = (id: string, by: ReturnType<typeof who>, to: string | null, over: object = {}) => ({
  id, content: `<p>${id}</p>`, account: by, createdAt: '2026-04-28T12:00:00Z', inReplyToId: to, repliesCount: 0, ...over,
}) as unknown as Status
const A = who('a'), B = who('b'), C = who('c')
const thread = (over: Partial<ThreadInitial> = {}): ThreadInitial => ({
  ancestors: [post('1', A, null)], focused: post('2', B, '1', { repliesCount: 2 }),
  descendants: [post('3', A, '2'), post('4', C, '2')], ...over,
})
// A Bluesky post nobody could judge: the card covers it.
const UNJUDGED = { bluesky: { moderation: null, viewerOf: null } }

describe('conversationOf', () => {
  it('counts the posts of each person, in the order they first wrote', () => {
    const c = conversationOf(thread(), 'example.social')
    expect(c.people.map((p) => [p.id, p.posts, p.started])).toEqual([['a', [0, 2], true], ['b', [1], false], ['c', [3], false]])
    expect(c.posts).toBe(4)
    expect(c.missing).toBeNull()
  })

  it('does not say who started a thread whose first post is a reply', () => {
    const c = conversationOf(thread({ ancestors: [post('1', A, '0')] }), 'example.social')
    expect(c.people.some((p) => p.started)).toBe(false)
  })

  it('says when replies can be missing', () => {
    const far = conversationOf(thread({ ancestors: [post('1', who('a', 'far.example'), null)] }), 'example.social')
    expect(far.missing).toBe('This conversation started on far.example. example.social may not have every reply.')
    const fewer = conversationOf(thread({ focused: post('2', B, '1', { repliesCount: 9 }) }), 'example.social')
    expect(fewer.missing).toBe('Some replies are not here.')
  })

  it('does not name the server of a first post that is covered or is itself a reply', () => {
    const far = who('a', 'far.example')
    const covered = conversationOf(thread({ ancestors: [post('1', far, null)] }), 'example.social', (s) => s.id === '1' ? null : { account: s.account, blurred: false })
    expect(covered.missing).toBe('Some replies may be missing.')
    expect(conversationOf(thread({ ancestors: [post('1', far, '0')] }), 'example.social').missing).toBe('Some replies may be missing.')
  })

  it('names nobody whose post the first render covers', () => {
    const c = conversationOf(thread({ descendants: [post('3', C, '2', UNJUDGED)] }), 'example.social')
    expect(c.people.map((p) => p.id)).toEqual(['a', 'b'])
  })
})

describe('<caribou-conversation> beside a thread', () => {
  const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)) }
  afterEach(() => {
    document.body.replaceChildren()
    clearKeptAlive()
    activeUserKey.value = null
    users.value = new Map()
    localStorage.clear()
    vi.restoreAllMocks()
  })

  const become = (over: object = {}) => addUserSession({
    userKey: 'a@example.social', server: 'example.social', token: 'TOKEN', vapidKey: '', account: A, createdAt: 1, ...over,
  } as unknown as UserSession)
  function signIn() {
    become()
    const client = activeClient.value!
    const { focused, ...context } = thread()
    return {
      fetchStatus: vi.spyOn(client, 'fetchStatus').mockResolvedValue(focused),
      fetchThread: vi.spyOn(client, 'fetchThread').mockResolvedValue(context),
    }
  }

  async function mount(initial: ThreadInitial | null = thread(), instance = 'example.social') {
    const shell = document.createElement('caribou-app-shell')
    shell.setAttribute('instance', instance)
    const main = document.createElement('caribou-thread') as CaribouThread
    main.statusId = '2'
    main.initial = initial
    const side = document.createElement('caribou-conversation') as CaribouConversation
    side.slot = 'aside'
    side.thread = thread()
    shell.append(main, side)
    document.body.append(shell)
    await flush()
    const buttons = () => [...side.shadowRoot!.querySelectorAll<HTMLButtonElement>('li button')]
    return {
      main, side, buttons,
      parts: () => [...main.shadowRoot!.querySelectorAll('li')].map((li) => li.getAttribute('data-part')),
      pressed: () => buttons().map((b) => b.getAttribute('aria-pressed')),
      status: () => side.shadowRoot!.querySelector('[role="status"]')!.textContent!.trim(),
    }
  }

  it('dims the others, and a second choice ends it', async () => {
    const t = await mount()
    expect(t.parts()).toEqual([null, null, null, null])
    expect(t.status()).toBe('')
    t.buttons()[0]!.click(); await flush()
    expect(t.pressed()).toEqual(['true', 'false', 'false'])
    expect(t.parts()).toEqual(['chosen', 'other', 'chosen', 'other'])
    expect(t.status()).toBe('Showing 2 posts by A. The other posts are dimmed.')
    t.buttons()[0]!.click(); await flush()
    expect(t.parts()).toEqual([null, null, null, null])
    expect(t.status()).toBe('Showing every post again.')
  })

  it('Escape ends it, but not when something else used the key', async () => {
    const t = await mount()
    t.buttons()[1]!.click(); await flush()
    const used = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
    used.preventDefault()
    window.dispatchEvent(used); await flush()
    expect(t.pressed()[1]).toBe('true')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await flush()
    expect(t.parts()).toEqual([null, null, null, null])
  })

  it('leaves out a person whose only post is covered', async () => {
    const t = await mount(thread({ descendants: [post('3', A, '2'), post('4', C, '2', UNJUDGED)] }))
    expect(t.buttons()).toHaveLength(2)
    expect(t.side.shadowRoot!.textContent).not.toContain('@c')
  })

  it('adds the writer of a reply that comes later', async () => {
    const t = await mount()
    t.buttons()[0]!.click(); await flush()
    t.main.initial = thread({ descendants: [post('3', A, '2'), post('4', C, '2'), post('5', who('d'), '2')] })
    await t.main.updateComplete
    await flush()
    expect(t.buttons()).toHaveLength(4)
    expect(t.parts()).toEqual(['chosen', 'other', 'chosen', 'other', 'other'])
  })

  it('clears the list and the choice when the post turns out to be gone', async () => {
    const { fetchStatus, fetchThread } = signIn()
    await mount(null)
    document.body.replaceChildren()
    // Back on the thread: the kept copy shows, then the server says 404.
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + READER_READ_MS + 1)
    let fail!: (e: Error) => void
    fetchStatus.mockReturnValue(new Promise((_, no) => { fail = no }))
    fetchThread.mockReturnValue(new Promise(() => {}))
    const t = await mount(null)
    t.buttons()[1]!.click(); await flush()
    expect(t.parts()).toEqual(['other', 'chosen', 'other', 'other'])
    fail(new CaribouError('not_found', 'HTTP 404')); await flush()
    expect(t.main.shadowRoot!.querySelector('[role="alert"]')).not.toBeNull()
    expect(t.side.shadowRoot!.querySelector('aside')).toBeNull()
    expect((t.side as unknown as { chosen: string | null }).chosen).toBeNull()
  })

  it('the panel keeps the main post\'s writer when the replies cannot load', async () => {
    const { fetchStatus, fetchThread } = signIn()
    fetchStatus.mockResolvedValue(post('2', B, '1'))
    fetchThread.mockRejectedValue(new CaribouError('unreachable', 'HTTP 503'))
    const t = await mount(null)
    expect(t.main.shadowRoot!.querySelector('[role="alert"]')).not.toBeNull()
    expect(t.side.shadowRoot!.querySelector('aside')).toBeNull()
    expect(conversationLink(t.main)!.post.value).toMatchObject({ main: true, author: { account: { id: 'b' } } })
  })

  it('an old copy, then a fresh one: the panel of the main post changes with no click', async () => {
    const ui = (blur = false) => ({ filter: false, blur, alert: false, inform: false, noOverride: false, reasons: [] })
    const judged = (blur: boolean) => ({ bluesky: { uri: 'at://did:plc:b/app.bsky.feed.post/2', viewerOf: null, moderation: { contexts: { contentView: ui(), contentList: ui(), contentMedia: ui(), avatar: ui(blur) } } } })
    const t = await mount(thread({ focused: post('2', B, '1', judged(false)) }))
    const link = conversationLink(t.main)!
    expect(link.post.value).toMatchObject({ main: true, author: { account: { id: 'b' }, blurred: false } })
    const fresh = post('2', { ...B, note: '<p>new bio</p>' } as typeof B, '1', judged(true))
    const card = [...t.main.shadowRoot!.querySelectorAll<CaribouStatusCard>('caribou-status-card')].find((c) => c.status?.id === '2')!
    t.main.initial = thread({ focused: fresh })
    await t.main.updateComplete; await flush()
    expect(link.post.value!.card).toBe(card)
    expect(link.post.value!.author).toMatchObject({ account: { note: '<p>new bio</p>' }, blurred: true })
  })

  it('says "You" only for the reader: same network, same server, same id', async () => {
    const t = await mount()
    const you = () => t.buttons().map((b) => b.querySelector('.name')!.textContent!.startsWith('You'))
    become({ userKey: 'z@other.example', server: 'other.example' }); await flush()
    expect(you()).toEqual([false, false, false])
    t.buttons()[0]!.click(); await flush()
    expect(t.status()).toContain('by A.')
    become({ userKey: 'did:plc:a@bsky', server: 'example.social', network: 'bluesky' }); await flush()
    expect(you()).toEqual([false, false, false])
    become({ userKey: 'a@example.social', server: 'EXAMPLE.social' }); await flush()
    expect(you()).toEqual([true, false, false])
  })

  it('ends the choice when only the chosen person is left', async () => {
    const t = await mount()
    t.buttons()[0]!.click(); await flush()
    const cards = [...t.main.shadowRoot!.querySelectorAll<CaribouStatusCard>('caribou-status-card')]
    for (const c of [cards[1]!, cards[3]!]) { c.shownAuthor = null; c.dispatchEvent(new Event('caribou:shown-author', { bubbles: true })) }
    await flush()
    expect(t.buttons()).toHaveLength(0)
    expect(t.parts()).toEqual([null, null, null, null])
  })

  it('shows the handles of two people with one name', async () => {
    const twin = { ...who('t'), displayName: 'A' }
    const t = await mount(thread({ descendants: [post('3', twin, '2')] }))
    const handles = t.buttons().map((b) => b.querySelector('.count[aria-hidden]')?.textContent ?? null)
    expect(handles).toEqual(['@a', null, '@t'])
  })

  it('shows nothing for one person', async () => {
    const t = await mount(thread({ ancestors: [], focused: post('2', A, null), descendants: [] }))
    expect(t.side.shadowRoot!.querySelector('aside')).toBeNull()
  })

  it('forgets the choice when the thread leaves the page', async () => {
    const t = await mount()
    t.buttons()[0]!.click(); await flush()
    const { parentElement } = t.main
    t.main.remove(); parentElement!.append(t.main); await flush()
    expect(t.parts()).toEqual([null, null, null, null])
    expect(t.buttons()).toHaveLength(3)
  })
})
