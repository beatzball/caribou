import { afterEach, describe, expect, it } from 'vitest'
import type { Status } from '@beatzball/caribou-mastodon-client'
import { clearKeptAlive } from '@beatzball/caribou-state'
import { conversationOf } from '../_conversation.js'
import '../caribou-app-shell.js'
import '../caribou-thread.js'
import '../caribou-conversation.js'
import type { CaribouThread, ThreadInitial } from '../caribou-thread.js'
import type { CaribouConversation } from '../caribou-conversation.js'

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

  it('names nobody whose post the first render covers', () => {
    const c = conversationOf(thread({ descendants: [post('3', C, '2', UNJUDGED)] }), 'example.social')
    expect(c.people.map((p) => p.id)).toEqual(['a', 'b'])
  })
})

describe('<caribou-conversation> beside a thread', () => {
  const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)) }
  afterEach(() => { document.body.replaceChildren(); clearKeptAlive() })

  async function mount(initial = thread()) {
    const shell = document.createElement('caribou-app-shell')
    shell.setAttribute('instance', 'example.social')
    const main = document.createElement('caribou-thread') as CaribouThread
    main.statusId = '2'
    main.initial = initial
    const side = document.createElement('caribou-conversation') as CaribouConversation
    side.slot = 'aside'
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
