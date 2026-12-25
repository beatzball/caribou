import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CaribouClient, Relationship } from '@beatzball/caribou-mastodon-client'
import {
  activeClient, activeUserKey, addUserSession, clearKeptAlive, localNote, relationshipCache, relationshipKey, users, type UserSession,
} from '@beatzball/caribou-state'
import '../caribou-note.js'
import type { CaribouNote } from '../caribou-note.js'

const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)) }
const rel = (note: string) => ({ id: '7', following: true, followedBy: false, note }) as Relationship

describe('<caribou-note>', () => {
  afterEach(() => {
    document.body.replaceChildren()
    clearKeptAlive()
    relationshipCache.value = new Map()
    activeUserKey.value = null
    users.value = new Map()
    localStorage.clear()
    vi.restoreAllMocks()
  })

  function signIn(name = 'me') {
    addUserSession({ userKey: `${name}@example.social`, server: 'example.social', token: 'T', vapidKey: '', account: null, createdAt: 1 } as unknown as UserSession)
    const client = activeClient.value!
    relationshipCache.value = new Map([[relationshipKey(client.userKey, '7'), rel('old note')]])
    return { client, setNote: vi.spyOn(client as Required<CaribouClient>, 'setNote').mockImplementation(async (_id, note) => rel(note)) }
  }
  async function mount(accountId = '7') {
    const el = document.createElement('caribou-note') as CaribouNote
    Object.assign(el, { accountId, name: 'Maren' })
    document.body.append(el)
    await flush()
    const box = el.shadowRoot!.querySelector('textarea')!
    return {
      el, box,
      type: async (text: string) => { box.value = text; box.dispatchEvent(new Event('input')); await flush() },
      leave: async () => { box.dispatchEvent(new Event('change')); await flush() },
      status: () => el.shadowRoot!.querySelector('[role="status"]')!.textContent,
      where: () => el.shadowRoot!.querySelector('#where')!.textContent,
      retry: () => el.shadowRoot!.querySelector<HTMLElement>('caribou-button'),
    }
  }

  it('shows the note, saves on leaving the box, and only when it changed', async () => {
    const { setNote } = signIn()
    const t = await mount()
    expect(t.box.value).toBe('old note')
    expect(t.where()).toBe('Other people do not see this. It is saved with your account on example.social.')
    await t.leave()
    expect(setNote).not.toHaveBeenCalled()
    await t.type('met at the quay')
    expect(setNote).not.toHaveBeenCalled()
    await t.leave()
    expect(setNote.mock.calls).toEqual([['7', 'met at the quay']])
    expect(t.status()).toBe('Saved.')
    expect(localStorage.getItem('caribou.notes.me@example.social')).toBeNull()
  })

  it('a failed save keeps the text, also for the next visit, and Try again saves it', async () => {
    const { setNote } = signIn()
    setNote.mockRejectedValue(new Error('500'))
    const t = await mount()
    await t.type('met at the quay'); await t.leave()
    expect(t.box.value).toBe('met at the quay')
    expect(t.status()).toBe('Could not save your note. The text is still here.')
    t.el.remove(); await flush()
    const again = await mount()
    expect(again.box.value).toBe('met at the quay')
    setNote.mockImplementation(async (_id, note) => rel(note))
    again.retry()!.click(); await flush()
    expect(again.status()).toBe('Saved.')
    expect(again.retry()).toBeNull()
    again.el.remove(); await flush()
    expect((await mount()).status()).toBe('')
  })

  it('saves what was typed when the panel goes away', async () => {
    const { setNote } = signIn()
    const t = await mount()
    await t.type('half a thought')
    t.el.remove(); await flush()
    expect(setNote.mock.calls).toEqual([['7', 'half a thought']])
  })

  it('after an account change nothing is sent for either account', async () => {
    const first = signIn()
    const t = await mount()
    await t.type('about Maren')
    const second = signIn('other')
    await t.leave()
    t.el.remove(); await flush()
    expect(first.setNote).not.toHaveBeenCalled()
    expect(second.setNote).not.toHaveBeenCalled()
  })

  it('text typed while a save runs is not overwritten by the answer', async () => {
    const { setNote } = signIn()
    let done!: (r: Relationship) => void
    setNote.mockReturnValueOnce(new Promise((r) => { done = r }))
    const t = await mount()
    await t.type('one'); await t.leave()
    await t.type('one two')
    done(rel('one')); await flush()
    expect(t.box.value).toBe('one two')
    await t.leave()
    expect(setNote).toHaveBeenLastCalledWith('7', 'one two')
  })

  it('Bluesky: the note stays in this browser, and it says so', async () => {
    // The real client of a Bluesky account, which answers to every name.
    addUserSession({ userKey: 'did:plc:me@bsky', network: 'bluesky', did: 'did:plc:me', handle: 'me.example.com', server: 'example.com', token: '', vapidKey: '', account: null, createdAt: 1 } as unknown as UserSession)
    const client = activeClient.value!
    expect(client.setNote).toBeDefined()
    const fetched = vi.spyOn(globalThis, 'fetch')
    const t = await mount('did:plc:bob')
    expect(t.where()).toContain('stays in this browser. Signing out here deletes it.')
    await t.type('met at the quay'); await t.leave()
    expect(t.status()).toBe('Saved.')
    expect(localNote(client.userKey, 'did:plc:bob')).toBe('met at the quay')
    expect(fetched).not.toHaveBeenCalled()
  })
})
