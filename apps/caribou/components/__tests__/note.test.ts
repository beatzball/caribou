import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaribouClient, Relationship } from '@beatzball/caribou-mastodon-client'
import {
  activeClient, activeUserKey, addUserSession, clearKeptAlive, localNote, relationshipCache, relationshipKey, signOutActive, users, type UserSession,
} from '@beatzball/caribou-state'
import '../caribou-note.js'
import { _testOnlyResetNotes } from '../_note-edits.js'
import { resetLanding, switchToAccount } from '../_switch-account.js'
import type { CaribouNote } from '../caribou-note.js'

const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)) }
const rel = (note: string) => ({ id: '7', following: true, followedBy: false, note }) as Relationship

describe('<caribou-note>', () => {
  const toasts: unknown[] = []
  const onToast = (e: Event) => { toasts.push((e as CustomEvent).detail) }
  /** Whether the browser would ask before it leaves the page. */
  const leave = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
  beforeEach(() => { toasts.length = 0; window.addEventListener('caribou:toast', onToast) })
  afterEach(() => {
    window.removeEventListener('caribou:toast', onToast)
    _testOnlyResetNotes()
    resetLanding()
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
    expect(t.where()).toBe('Maren does not see this. It is saved with your account on example.social. The people who run example.social can read it.')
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

  it('text of an account goes out with that account\'s client only, also after a change', async () => {
    const first = signIn()
    const t = await mount()
    await t.type('about Maren')
    const second = signIn('other')
    t.el.remove(); await flush()
    expect(first.setNote.mock.calls).toEqual([['7', 'about Maren']])
    expect(second.setNote).not.toHaveBeenCalled()
    expect((await mount()).box.value).toBe('old note')
  })

  it('a failure of the earlier account shows on the way back to it, and never in the other', async () => {
    const first = signIn()
    first.setNote.mockRejectedValue(new Error('500'))
    const t = await mount()
    await t.type('about Maren'); await t.leave()
    t.el.remove()
    signIn('other')
    const other = await mount()
    expect([other.box.value, other.status()]).toEqual(['old note', ''])
    other.el.remove()
    activeUserKey.value = 'me@example.social'
    const back = await mount()
    expect([back.box.value, back.retry() !== null]).toEqual(['about Maren', true])
  })

  it('a sign-out forgets text that was not saved, and sends nothing', async () => {
    const { setNote } = signIn()
    const t = await mount()
    await t.type('about Maren')
    signOutActive(); await flush()
    expect(leave()).toBe(false)
    t.el.remove(); await flush()
    expect(setNote).not.toHaveBeenCalled()
    signIn()
    expect((await mount()).box.value).toBe('old note')
  })

  it('a failure after the box came back shows there, with the text', async () => {
    const { setNote } = signIn()
    let fail!: (e: Error) => void
    setNote.mockReturnValueOnce(new Promise((_, no) => { fail = no }))
    const t = await mount()
    await t.type('met at the quay')
    t.el.remove(); await flush()
    const again = await mount()
    expect([again.box.value, again.status()]).toEqual(['met at the quay', 'Saving…'])
    fail(new Error('500')); await flush()
    expect([again.box.value, again.status()]).toEqual(['met at the quay', 'Could not save your note. The text is still here.'])
    expect(toasts).toEqual([])
  })

  it('a try that works after the box came back clears the failure', async () => {
    const { setNote } = signIn()
    setNote.mockRejectedValueOnce(new Error('500'))
    const t = await mount()
    await t.type('met at the quay'); await t.leave()
    let done!: (r: Relationship) => void
    setNote.mockReturnValueOnce(new Promise((r) => { done = r }))
    t.retry()!.click(); await flush()
    t.el.remove(); await flush()
    const again = await mount()
    done(rel('met at the quay')); await flush()
    expect([again.box.value, again.status(), again.retry()]).toEqual(['met at the quay', 'Saved.', null])
    again.el.remove(); await flush()
    expect(setNote).toHaveBeenCalledTimes(2)
  })

  it('a failure with no box on the page is said once, without the text', async () => {
    const { setNote } = signIn()
    setNote.mockRejectedValue(new Error('500'))
    const t = await mount()
    await t.type('secret words')
    t.el.remove(); await flush()
    expect(toasts).toEqual([{ kind: 'error', message: 'Could not save your note on Maren.' }])
    expect((await mount()).box.value).toBe('secret words')
  })

  it('saves a second after the last key', async () => {
    const { setNote } = signIn()
    const t = await mount()
    await t.type('one')
    await new Promise((r) => setTimeout(r, 600))
    await t.type('one two')
    await new Promise((r) => setTimeout(r, 600))
    expect(setNote).not.toHaveBeenCalled()
    await new Promise((r) => setTimeout(r, 500))
    expect(setNote.mock.calls).toEqual([['7', 'one two']])
    expect(t.status()).toBe('Saved.')
  })

  it('leaving the page asks only while text is not saved', async () => {
    const { setNote } = signIn()
    const added = vi.spyOn(window, 'addEventListener')
    const t = await mount()
    expect(added.mock.calls.filter(([n]) => n === 'beforeunload')).toEqual([])
    expect(leave()).toBe(false)
    let done!: (r: Relationship) => void
    setNote.mockReturnValueOnce(new Promise((r) => { done = r }))
    await t.type('one')
    // It asks, and sends the text meanwhile.
    expect(leave()).toBe(true)
    expect(setNote).toHaveBeenCalledTimes(1)
    expect(leave()).toBe(true)
    done(rel('one')); await flush()
    expect(leave()).toBe(false)
    setNote.mockRejectedValueOnce(new Error('500'))
    await t.type('two'); await t.leave()
    expect(leave()).toBe(true)
  })

  it('an account switch waits for the save before it loads the page', async () => {
    const { setNote } = signIn('other')
    signIn()
    void setNote
    const mine = vi.mocked(activeClient.value!.setNote!)
    let done!: (r: Relationship) => void
    mine.mockReturnValueOnce(new Promise((r) => { done = r }))
    const t = await mount()
    await t.type('one')
    const replace = vi.fn()
    const landed = switchToAccount('other@example.social', { fetch: vi.fn(async () => new Response('{}')), replace, path: '/home' })
    await flush()
    expect(mine).toHaveBeenCalledWith('7', 'one')
    expect(replace).not.toHaveBeenCalled()
    done(rel('one')); await landed
    expect(replace).toHaveBeenCalled()
    expect(leave()).toBe(false)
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
    expect(t.where()).toBe('Maren does not see this. Bluesky has no private notes, so it stays in this browser. Signing out here deletes it.')
    await t.type('met at the quay'); await t.leave()
    expect(t.status()).toBe('Saved.')
    expect(localNote(client.userKey, 'did:plc:bob')).toBe('met at the quay')
    expect(fetched).not.toHaveBeenCalled()
  })
})
