import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toUserKey, type UserKey } from '@beatzball/caribou-auth'
import {
  activeUserKey, addUserSession, isSignedOut, signInsOf, switchAccount, users, type UserSession,
} from '@beatzball/caribou-state'
import { land } from '../_switch-account.js'
import { installUnauthorizedHandler } from '../_unauthorized.js'
import { _testOnlyResetNotice, signedOutAllNotice, signOutEverywhere, signOutHere } from '../_signout-all.js'
import { blueskyAccountPage, type CaribouSignoutAll } from '../caribou-signout-all.js'

const confirm = vi.hoisted(() => vi.fn(async () => true))
vi.mock('../caribou-confirm-dialog.js', () => ({ confirmDialog: confirm }))
vi.mock('../_switch-account.js', async (original) => ({
  ...(await original<object>()), land: vi.fn(async () => {}), claimSignOut: vi.fn(() => true),
}))

const alice = toUserKey('alice', 'one.example')
const bob = toUserKey('bob', 'one.example')

const BYE = { name: '@alice@one.example', server: 'one.example' }

const session = (userKey: UserKey, over: object = {}) => ({
  userKey, server: 'one.example', token: `T-${userKey}`, generation: `G-${userKey}`, clientId: 'CID',
  vapidKey: '', account: null, createdAt: 1, ...over,
}) as UserSession

let sent: { server: string; token: string; clientId?: string }[]
let answers: (() => Response | Promise<Response>)[]
const outcome = (o: string) => () => Response.json({ outcome: o })

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  _testOnlyResetNotice()
  users.value = new Map()
  activeUserKey.value = null
  confirm.mockClear()
  vi.mocked(land).mockClear()
  sent = []
  answers = []
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(init.body as string))
    return (answers.shift() ?? outcome('done'))()
  })
  addUserSession(session(bob))
  addUserSession(session(alice))
  localStorage.setItem(`caribou.drafts.${alice}`, '[]')
})
afterEach(() => { document.body.replaceChildren(); vi.unstubAllGlobals() })

describe('signOutEverywhere', () => {
  it('done: signs out of that account only, marks it for the other tabs, and lands', async () => {
    expect(await signOutEverywhere(alice, BYE)).toBe('done')
    expect(sent).toEqual([{ server: 'one.example', token: `T-${alice}`, clientId: 'CID' }])
    expect([...users.value.keys()]).toEqual([bob])
    expect(activeUserKey.value).toBe(bob)
    expect(isSignedOut(`G-${alice}`)).toBe(true)
    expect(localStorage.getItem(`caribou.drafts.${alice}`)).toBeNull()
    expect(land).toHaveBeenCalledOnce()
  })

  it.each(['refused', 'failed'] as const)('%s: the account stays signed in', async (o) => {
    answers = [outcome(o)]
    expect(await signOutEverywhere(alice, BYE)).toBe(o)
    expect(activeUserKey.value).toBe(alice)
    expect(localStorage.getItem(`caribou.drafts.${alice}`)).toBe('[]')
    expect(land).not.toHaveBeenCalled()
  })

  it('a server error, a broken answer and no answer are failures', async () => {
    answers = [
      () => new Response('', { status: 429 }), () => new Response('<html>'), outcome('what'),
      () => Promise.reject(new TypeError('offline')),
    ]
    for (let i = 0; i < 4; i++) expect(await signOutEverywhere(alice, BYE)).toBe('failed')
    expect(users.value.has(alice)).toBe(true)
  })

  it('an account that is not active leaves without a page load', async () => {
    expect(await signOutEverywhere(bob, BYE)).toBe('done')
    expect(activeUserKey.value).toBe(alice)
    expect(users.value.has(bob)).toBe(false)
    expect(land).not.toHaveBeenCalled()
  })

  it('a second call while the first runs sends nothing', async () => {
    let go!: (r: Response) => void
    answers = [() => new Promise((r) => { go = r })]
    const first = signOutEverywhere(alice, BYE)
    expect(await signOutEverywhere(alice, BYE)).toBe('failed')
    expect(sent).toHaveLength(1)
    go(Response.json({ outcome: 'done' }))
    expect(await first).toBe('done')
  })

  it('its own 401 does not end the sign-in in the middle; a later one does', async () => {
    const target = new EventTarget()
    const landed = vi.fn()
    installUnauthorizedHandler(target, landed)
    const refuse = () => target.dispatchEvent(new CustomEvent('caribou:unauthorized', { detail: { userKey: alice, generation: `G-${alice}` } }))
    answers = [() => { refuse(); return Response.json({ outcome: 'failed' }) }]
    await signOutEverywhere(alice, BYE)
    expect(users.value.has(alice)).toBe(true)
    refuse()
    expect(users.value.has(alice)).toBe(false)
    expect(landed).toHaveBeenCalledOnce()
  })

  it('a newer stored sign-in is ended too', async () => {
    const newer = session(alice, { token: 'T2', generation: 'G2' })
    localStorage.setItem('caribou.users', JSON.stringify([[alice, newer]]))
    expect(signInsOf(alice)).toHaveLength(2)
    expect(await signOutEverywhere(alice, BYE)).toBe('done')
    expect(sent.map((s) => s.token)).toEqual([`T-${alice}`, 'T2'])
    expect(localStorage.getItem('caribou.users')).not.toContain('T2')
  })

  it('a sign-in with another token that came meanwhile stays', async () => {
    answers = [() => {
      localStorage.setItem('caribou.users', JSON.stringify([[alice, session(alice, { token: 'T2', generation: 'G2' })]]))
      return Response.json({ outcome: 'done' })
    }]
    expect(await signOutEverywhere(alice, BYE)).toBe('failed')
    expect(localStorage.getItem('caribou.users')).toContain('T2')
  })

  it('"only here" sends nothing', () => {
    signOutHere(alice)
    expect(sent).toEqual([])
    expect(users.value.has(alice)).toBe(false)
    expect(land).toHaveBeenCalledOnce()
  })

  it('the start page says it once', async () => {
    signOutHere(bob)
    await signOutEverywhere(alice, BYE)
    expect(signedOutAllNotice()).toEqual(BYE)
    expect(sessionStorage.length).toBe(0)
  })
})

describe('caribou-signout-all', () => {
  async function mount() {
    const el = document.createElement('caribou-signout-all') as CaribouSignoutAll
    document.body.append(el)
    await el.updateComplete
    const all = (sel: string) => [...el.shadowRoot!.querySelectorAll<HTMLElement>(sel)]
    const settle = async () => { await new Promise((r) => setTimeout(r, 0)); await el.updateComplete }
    return { el, all, settle }
  }

  it('has a button for each Mastodon account, and nothing with no account', async () => {
    const { el, all } = await mount()
    expect(all('.all').map((b) => b.textContent!.trim())).toEqual([
      'End this sign-in of @alice@one.example', 'End this sign-in of @bob@one.example',
    ])
    users.value = new Map()
    await el.updateComplete
    expect(el.shadowRoot!.children).toHaveLength(0)
  })

  it('asks first; Cancel sends nothing, and a double click asks once', async () => {
    confirm.mockResolvedValueOnce(false)
    const { all, settle } = await mount()
    all('.all')[0]!.click()
    all('.all')[0]!.click()
    await settle()
    expect(confirm).toHaveBeenCalledOnce()
    expect(sent).toEqual([])
  })

  it('failed: Retry goes again without a question', async () => {
    answers = [outcome('failed')]
    const { all, settle } = await mount()
    all('.all')[1]!.click()
    await settle()
    expect(all('[role="alert"]')[0]!.textContent).toContain('still signed in')
    all('.retry')[0]!.click()
    await settle()
    expect(confirm).toHaveBeenCalledOnce()
    expect(sent).toHaveLength(2)
    expect(all('.all')).toHaveLength(1)
    expect(all('[role="status"]')[0]!.textContent).toMatch(/^Signed out of @bob@one.example here and in the browsers that share this sign-in/)
    expect(all('[role="status"]')[0]!.textContent).not.toContain('all devices')
  })

  it('refused: the way by hand, and "only here"', async () => {
    answers = [outcome('refused')]
    const { all, settle } = await mount()
    all('.all')[0]!.click()
    await settle()
    expect(all('.problem a')[0]!.getAttribute('href')).toBe('https://one.example/oauth/authorized_applications')
    expect(all('.retry')).toHaveLength(0)
    all('.here')[0]!.click()
    expect(activeUserKey.value).toBe(bob)
  })

  it('Bluesky: one line, no button', async () => {
    const did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
    const key = `${did}@bsky` as UserKey
    users.value = new Map([[key, {
      userKey: key, network: 'bluesky', did, handle: 'carol.example', pds: 'https://oak.us-east.host.bsky.network',
      generation: 'G', account: null, createdAt: 1,
    } as UserSession]])
    switchAccount(key)
    const { all } = await mount()
    expect(all('.all')).toHaveLength(0)
    expect(all('.bluesky a').map((a) => a.getAttribute('href'))).toEqual(['https://bsky.social/account'])
    expect(blueskyAccountPage('https://pds.example.com')).toEqual({ url: 'https://pds.example.com/account', sure: false })
    expect(blueskyAccountPage('nonsense')).toBeNull()
  })
})
