import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toUserKey } from '@beatzball/caribou-auth'
import type { CaribouClient, Relationship } from '@beatzball/caribou-mastodon-client'
import { localNote, noteCount, notesKey, saveLocalNote } from '../notes.js'
import { _testOnlyResetSignedOut } from '../signed-out.js'
import { activeUserKey, addUserSession, signOutActive, users, type UserSession } from '../users.js'
import { _testOnlyResetRelationships, relationshipCache, relationshipKey, saveServerNote } from '../relationships.js'

const me = toUserKey('me', 'example.social')
const bob = 'did:plc:bob'

beforeEach(() => {
  localStorage.clear()
  _testOnlyResetSignedOut()
  _testOnlyResetRelationships()
  relationshipCache.value = new Map()
  users.value = new Map()
  activeUserKey.value = null
})
afterEach(() => vi.restoreAllMocks())

describe('notes in this browser', () => {
  it('keeps one note for each account and each reader, and removes an empty one', () => {
    expect(localNote(me, bob)).toBe('')
    expect(saveLocalNote(me, bob, 'met at the quay')).toBe(true)
    expect(saveLocalNote(me, '__proto__', 'odd id')).toBe(true)
    expect(localNote(me, bob)).toBe('met at the quay')
    expect(localNote(toUserKey('other', 'example.social'), bob)).toBe('')
    expect(localNote(me, 'constructor')).toBe('')
    saveLocalNote(me, '__proto__', '')
    expect(noteCount(me)).toBe(1)
    saveLocalNote(me, bob, '')
    expect(localStorage.getItem(notesKey(me))).toBeNull()
  })

  it('reads a damaged value as no notes', () => {
    for (const bad of ['{', '[]', '3', '{"a":1}']) {
      localStorage.setItem(notesKey(me), bad)
      expect(noteCount(me)).toBe(0)
    }
  })

  it('says so when storage refuses', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full') } })
    try {
      expect(saveLocalNote(me, bob, 'x')).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('a sign-out deletes them, and a late save stores nothing', () => {
    addUserSession({ userKey: me, server: 'example.social', token: 'T', vapidKey: '', account: null, createdAt: 1 } as unknown as UserSession)
    saveLocalNote(me, bob, 'met at the quay')
    signOutActive()
    expect(localStorage.getItem(notesKey(me))).toBeNull()
    expect(saveLocalNote(me, bob, 'late')).toBe(false)
    expect(localStorage.getItem(notesKey(me))).toBeNull()
  })
})

describe('saveServerNote', () => {
  const old = { id: '7', following: true, note: 'old' } as Relationship
  const cached = () => relationshipCache.value.get(relationshipKey(me, '7'))
  const client = (setNote?: CaribouClient['setNote']) => ({ userKey: me, capabilities: { network: 'mastodon' }, setNote }) as unknown as CaribouClient

  it('saves, and keeps the rest of the relationship', async () => {
    relationshipCache.value = new Map([[relationshipKey(me, '7'), old]])
    const setNote = vi.fn(async (_id: string, note: string) => ({ ...old, note }))
    expect(await saveServerNote(client(setNote), '7', 'new')).toBe(true)
    expect(setNote).toHaveBeenCalledWith('7', 'new')
    expect(cached()).toEqual({ ...old, note: 'new' })
  })

  it('a failure puts the old note back, with no toast and nothing in the log', async () => {
    relationshipCache.value = new Map([[relationshipKey(me, '7'), old]])
    const toasts: unknown[] = []
    const onToast = (e: Event) => toasts.push(e)
    window.addEventListener('caribou:toast', onToast)
    const logs = (['log', 'warn', 'error', 'info'] as const).map((m) => vi.spyOn(console, m))
    expect(await saveServerNote(client(vi.fn(async () => { throw new Error('500') })), '7', 'secret words')).toBe(false)
    window.removeEventListener('caribou:toast', onToast)
    expect(cached()).toEqual(old)
    expect(toasts).toEqual([])
    for (const l of logs) expect(l).not.toHaveBeenCalled()
  })

  it('does nothing on a network with no notes', async () => {
    const setNote = vi.fn()
    expect(await saveServerNote({ userKey: me, capabilities: { network: 'bluesky' }, setNote } as unknown as CaribouClient, '7', 'x')).toBe(false)
    expect(setNote).not.toHaveBeenCalled()
    expect(await saveServerNote(client(), '7', 'x')).toBe(false)
    expect(cached()).toBeUndefined()
  })
})
