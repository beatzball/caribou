import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  activeUserKey, addUserSession, loadFromStorage, switchAccount, users,
} from '@beatzball/caribou-state'
import type { UserKey } from '@beatzball/caribou-auth'
import { applyNetwork, networkOf, startNetwork } from '../_network.js'
import { NETWORK_ATTR, NETWORK_HEAD } from '../../server/lib/network-head.js'

type Store = Record<string, string>

const MASTO = 'alice@example.social'
const BSKY = 'did:plc:aliceaaaaaaaaaaaaaaaaaaa@bsky'
const masto = (extra: object = {}) => [MASTO, { userKey: MASTO, server: 'example.social', token: 'T', ...extra }]
const bsky = [BSKY, { userKey: BSKY, network: 'bluesky', did: 'did:plc:aliceaaaaaaaaaaaaaaaaaaa', handle: 'alice.example.com', pds: 'https://pds.example.test' }]
const stored = (active: string | null, entries: unknown[]): Store => ({
  'caribou.activeUserKey': JSON.stringify(active),
  'caribou.users': JSON.stringify(entries),
})

// Each case: localStorage, and the network that must be on <html>. The head
// script and the client (`loadFromStorage`, then `startNetwork`) must agree.
const CASES: Array<[string, Store | null, 'mastodon' | 'bluesky' | null]> = [
  ['nothing stored', {}, null],
  ['Mastodon, stored before Bluesky (no network)', stored(MASTO, [masto()]), 'mastodon'],
  ['Mastodon, with its network', stored(MASTO, [masto({ network: 'mastodon' })]), 'mastodon'],
  ['Bluesky', stored(BSKY, [bsky]), 'bluesky'],
  ['two accounts, Mastodon active', stored(MASTO, [bsky, masto()]), 'mastodon'],
  ['two accounts, Bluesky active', stored(BSKY, [masto(), bsky]), 'bluesky'],
  ['the key twice: the last entry wins', stored(MASTO, [masto(), [MASTO, { userKey: MASTO, network: 'bluesky' }]]), 'bluesky'],
  ['signed out', stored(null, [masto(), bsky]), null],
  ['active key names no stored account', stored(BSKY, [masto()]), null],
  ['active key is not a user key', stored('alice', [['alice', { userKey: 'alice', network: 'bluesky' }]]), null],
  ['users stored, no active key', { 'caribou.users': JSON.stringify([bsky]) }, null],
  ['broken active key', { ...stored(BSKY, [bsky]), 'caribou.activeUserKey': '{' }, null],
  ['users not a list', { ...stored(BSKY, [bsky]), 'caribou.users': '{}' }, null],
  ['broken users JSON', { ...stored(BSKY, [bsky]), 'caribou.users': '[' }, null],
  // A damaged entry is skipped; the good ones stay (#340).
  ['a null entry beside the active account', stored(MASTO, [null, masto()]), 'mastodon'],
  ['an entry that is not a list', stored(BSKY, ['x', 7, {}, bsky]), 'bluesky'],
  ['the active account has a null session', stored(MASTO, [[MASTO, null], bsky]), null],
  ['the active account has no session', stored(MASTO, [[MASTO]]), null],
  ['the active account has a text session', stored(MASTO, [[MASTO, 'x']]), null],
  ['the key twice, the last one damaged', stored(BSKY, [bsky, [BSKY, null]]), 'bluesky'],
  ['storage blocked', null, null],
]

function fakeStorage(store: Store | null): Storage {
  if (!store) {
    return { getItem: () => { throw new DOMException('blocked', 'SecurityError') } } as unknown as Storage
  }
  return { getItem: (k: string) => (k in store ? store[k] : null) } as unknown as Storage
}

const SCRIPT = /<script>(.*)<\/script>$/.exec(NETWORK_HEAD)![1]!

// Runs the head script on a document whose parser stopped in the head.
function runHeadScript(local: Store | null, before: string | null = null) {
  const doc = document.implementation.createHTMLDocument('')
  doc.body.remove()
  if (before) doc.documentElement.setAttribute(NETWORK_ATTR, before)
  new Function('localStorage', 'document', SCRIPT)(fakeStorage(local), doc)
  return doc.documentElement.getAttribute(NETWORK_ATTR)
}

function resetState() {
  users.value = new Map()
  activeUserKey.value = null
  localStorage.clear()
}

describe('the head script and the client agree', () => {
  let stop: (() => void) | undefined
  beforeEach(resetState)
  afterEach(() => {
    stop?.()
    stop = undefined
    vi.restoreAllMocks()
    resetState()
    document.documentElement.removeAttribute(NETWORK_ATTR)
  })

  it.each(CASES)('%s', (_name, local, want) => {
    expect(runHeadScript(local)).toBe(want)
    // A stale mark from an earlier page never survives.
    expect(runHeadScript(local, want === 'bluesky' ? 'mastodon' : 'bluesky')).toBe(want)

    if (local) for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v)
    else vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError') })
    loadFromStorage()
    stop = startNetwork(document)
    expect(document.documentElement.getAttribute(NETWORK_ATTR)).toBe(want)
  })
})

describe('NETWORK_HEAD', () => {
  it('is one style and one script, with no line breaks', () => {
    expect(NETWORK_HEAD).toMatch(/^<style>[^<]*<\/style><script>.*<\/script>$/)
    expect(NETWORK_HEAD.split('</script>')).toHaveLength(2)
    expect(NETWORK_HEAD).not.toContain('\n')
  })

  it('shows one icon per network through custom properties, and none of them unset', () => {
    const style = /<style>(.*)<\/style>/.exec(NETWORK_HEAD)![1]!
    expect(style).toContain('html[data-network="mastodon"]{--caribou-net-none:none;--caribou-net-mastodon:inline-flex;--caribou-plate:flex}')
    expect(style).toContain('html[data-network="bluesky"]{--caribou-net-none:none;--caribou-net-bluesky:inline-flex;--caribou-plate:flex;--caribou-plate-avatar:50%}')
  })
})

describe('networkOf', () => {
  it('is Bluesky only for a Bluesky session', () => {
    expect(networkOf({ network: 'bluesky' })).toBe('bluesky')
    expect(networkOf({ network: 'mastodon' })).toBe('mastodon')
    expect(networkOf({})).toBe('mastodon')
  })
})

describe('applyNetwork', () => {
  afterEach(() => { document.documentElement.removeAttribute(NETWORK_ATTR) })

  it('sets the attribute, and removes it for no account', () => {
    applyNetwork(document, 'bluesky')
    expect(document.documentElement.getAttribute(NETWORK_ATTR)).toBe('bluesky')
    applyNetwork(document, null)
    expect(document.documentElement.hasAttribute(NETWORK_ATTR)).toBe(false)
  })
})

describe('startNetwork', () => {
  let stop: (() => void) | undefined
  const attr = () => document.documentElement.getAttribute(NETWORK_ATTR)
  beforeEach(resetState)
  afterEach(() => {
    stop?.()
    stop = undefined
    resetState()
    document.documentElement.removeAttribute(NETWORK_ATTR)
  })

  it('follows sign-in, a switch and sign-out without a reload', () => {
    stop = startNetwork(document)
    expect(attr()).toBeNull()

    addUserSession({ userKey: MASTO as UserKey, server: 'example.social', token: 'T', vapidKey: '', account: null, createdAt: 1 })
    expect(attr()).toBe('mastodon')

    addUserSession({
      userKey: BSKY as UserKey, network: 'bluesky', did: 'did:plc:aliceaaaaaaaaaaaaaaaaaaa',
      handle: 'alice.example.com', pds: 'https://pds.example.test', account: null, createdAt: 2,
    })
    expect(attr()).toBe('bluesky')

    expect(switchAccount(MASTO as UserKey)).toBe(true)
    expect(attr()).toBe('mastodon')

    activeUserKey.value = null
    expect(attr()).toBeNull()
  })

  it('stops following once stopped', () => {
    stop = startNetwork(document)
    stop()
    stop = undefined
    addUserSession({ userKey: MASTO as UserKey, server: 'example.social', token: 'T', vapidKey: '', account: null, createdAt: 1 })
    expect(attr()).toBeNull()
  })
})
