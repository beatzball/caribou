import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Account, AccountAbout, Relationship, Status } from '@beatzball/caribou-mastodon-client'
import type * as ClientModule from '@beatzball/caribou-mastodon-client'
import { activeClient, activeUserKey, addUserSession, clearKeptAlive, relationshipCache, relationshipKey, users, type UserSession } from '@beatzball/caribou-state'
import '../caribou-writer.js'
import { WAIT_MS, type CaribouWriter } from '../caribou-writer.js'
import '../caribou-app-shell.js'
import '../caribou-status-card.js'
import { choosePost, conversationLink } from '../_conversation.js'
import { _testOnlyResetBlueskyVeil, _testOnlyVeilLoaded, setBlueskyReader } from '../_bluesky-moderation.js'
import {
  ALICE, BOB, BSKY_LABELER, DEFS, author, blueskyClient, fakeAgent, label, mappedPost, post as bskyPost, prefs, readerOf, signInBluesky,
} from './_bluesky-helpers.js'
import type { CaribouStatusCard } from '../caribou-status-card.js'

vi.mock('@beatzball/caribou-mastodon-client', async (importOriginal) => {
  const real = await importOriginal<typeof ClientModule>()
  const { blueskyClients: made } = await import('./_bluesky-clients.js')
  return {
    ...real,
    createCaribouClient: (...args: Parameters<typeof real.createCaribouClient>) =>
      (made.get(args[0]) as ReturnType<typeof real.createCaribouClient> | undefined) ?? real.createCaribouClient(...args),
  }
})

const who = (id: string, name = id.toUpperCase()) => ({
  id, username: id, acct: id, displayName: name, avatar: '', avatarStatic: '', url: `https://example.social/@${id}`,
  note: `<p>bio of ${id}<img src=x onerror=alert(1)></p>`,
}) as unknown as Account
const post = (id: string, by: Account) => ({ id, content: `<p>${id}</p>`, account: by, createdAt: '2026-04-28T12:00:00Z', inReplyToId: null }) as unknown as Status
const by = (s: Status) => ({ account: s.account, blurred: false })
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
    Object.assign(el, { author: by(status), instance: 'example.social' })
    document.body.append(el)
    await el.updateComplete
    const text = (sel: string) => el.shadowRoot!.querySelector(sel)?.textContent ?? null
    const show = async (s: Status) => { el.author = by(s); await el.updateComplete }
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
    Object.assign(el, { author: by(post('1', who('a'))), instance: 'example.social' })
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
    late(about('Late'))
    await wait()
    expect(t.text('.known')).toBe('Followed by Zoe, who you follow.')
    // The late answer was about the first writer, and is kept for them.
    await t.show(post('1', who('a')))
    expect(t.text('.known')).toBe('Followed by Late, who you follow.')
    await wait()
    expect(fetchAbout.mock.calls).toEqual([['a'], ['b']])
  })

  it('counts a muted or blocked person and does not name them, also when the reader mutes them later', async () => {
    const { fetchRelationships } = signIn()
    fetchRelationships.mockImplementation(async (ids) => ids.map((id) => rel(id, { muting: id === 'Bob', blocking: id === 'Dan' })))
    const t = await mount(post('1', who('a')))
    await wait()
    expect(t.text('.known')).toBe('Followed by Carol and 2 others you follow.')
    relationshipCache.value = new Map(relationshipCache.value).set(relationshipKey('me@example.social', 'Carol'), rel('Carol', { muting: true }))
    await t.el.updateComplete
    expect(t.text('.known')).toBe('Followed by 3 people you follow.')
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
  afterEach(() => {
    document.body.replaceChildren()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    clearKeptAlive()
    _testOnlyResetBlueskyVeil()
    relationshipCache.value = new Map()
    activeUserKey.value = null
    users.value = new Map()
    localStorage.clear()
  })
  const flush = async (ms = 0) => { await new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)) }
  const answered = () => flush(WAIT_MS + 20)
  const click = (c: CaribouStatusCard, sel: string) => c.shadowRoot!.querySelector<HTMLElement>(sel)!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))

  async function page(statuses: Status[], { instance = 'example.social', shellInstance }: { instance?: string; shellInstance?: string } = {}) {
    const shell = document.createElement('caribou-app-shell')
    shell.setAttribute('instance', shellInstance ?? instance)
    const cards = statuses.map((status) => Object.assign(document.createElement('caribou-status-card') as CaribouStatusCard, { status, instance }))
    shell.append(...cards)
    document.body.append(shell)
    await flush()
    const panel = () => shell.shadowRoot!.querySelector('caribou-right-rail')!.shadowRoot!.querySelector('caribou-writer')?.shadowRoot ?? null
    return { shell, cards, panel, text: (sel: string) => panel()?.querySelector(sel)?.textContent ?? null }
  }
  function signIn(name: string, server: string) {
    addUserSession({ userKey: `${name}@${server}`, server, token: 'T', vapidKey: '', account: who(name), createdAt: 1 } as unknown as UserSession)
    const client = activeClient.value!
    return {
      fetchAbout: vi.spyOn(client, 'fetchAbout').mockImplementation(async () => about('Bob')),
      fetchRelationships: vi.spyOn(client, 'fetchRelationships').mockImplementation(async (ids) => ids.map((id) => rel(id))),
    }
  }

  it('a click on the edge chooses the post; a click on its text does not', async () => {
    const { shell, cards } = await page([post('1', who('1')), post('2', who('2'))])
    const chosen = () => conversationLink(shell)!.post.value?.card ?? null
    click(cards[0]!, 'header')
    expect(chosen()).toBeNull()
    click(cards[0]!, '.row')
    expect(chosen()).toBe(cards[0])
    click(cards[1]!, '.row')
    expect(chosen()).toBe(cards[1])
    expect(cards.map((c) => c.hasAttribute('data-chosen'))).toEqual([false, true])
  })

  it('a fresh copy of the post changes the panel; another post in the card, or no card, ends the choice', async () => {
    const t = await page([post('1', who('a')), post('2', who('b'))])
    click(t.cards[0]!, '.row'); await flush()
    expect(t.text('.bio')).toBe('bio of a')
    t.cards[0]!.status = post('1', { ...who('a', 'New name'), note: '<p>new bio</p>' })
    await flush()
    expect(t.text('.bio')).toBe('new bio')
    expect(t.text('.name')).toBe('New name')
    t.cards[0]!.status = post('3', who('c')); await flush()
    expect(t.panel()).toBeNull()
    expect(t.cards[0]!.hasAttribute('data-chosen')).toBe(false)
    click(t.cards[1]!, '.row'); await flush()
    expect(t.text('.name')).toBe('B')
    t.cards[1]!.remove(); await flush()
    expect(t.panel()).toBeNull()
  })

  it('a choice brings the panel into view in the bar; the main post of a thread does not', async () => {
    const t = await page([post('1', who('a')), post('2', who('b'))])
    const about = t.shell.shadowRoot!.querySelector('caribou-right-rail')!.shadowRoot!.querySelector<HTMLElement>('.about')!
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(700)
    choosePost(conversationLink(t.shell)!, t.cards[0]!, { main: true }); await flush()
    expect(about.scrollTop).toBe(0)
    click(t.cards[1]!, '.row'); await flush()
    expect(about.scrollTop).toBe(700)
    // Something new about the same choice moves nothing.
    about.scrollTop = 0
    t.cards[1]!.status = post('2', who('b', 'New name')); await flush()
    expect(about.scrollTop).toBe(0)
  })

  it('the reader\'s own post has About the writer too', async () => {
    signIn('me', 'example.social')
    const t = await page([{ ...post('1', who('me')), url: 'https://example.social/@me/1' } as Status])
    t.cards[0]!.shadowRoot!.querySelector<HTMLElement>('[data-action="about"]')!.click(); await flush()
    expect(t.text('.line')).toBe('This is you.')
  })

  it('an id counts only on the server of the card: the page around it may name another', async () => {
    const { fetchAbout } = signIn('me', 'example.social')
    // The reader's own server read the profile; the shell still names the far one.
    const own = await page([post('1', who('7'))], { instance: 'example.social', shellInstance: 'far.example.com' })
    click(own.cards[0]!, '.row'); await answered()
    expect(fetchAbout).toHaveBeenCalledWith('7')
    expect(own.panel()!.querySelector('.who')!.getAttribute('href')).toBe('/@7@example.social')
    document.body.replaceChildren()
    fetchAbout.mockClear()
    const far = await page([post('1', who('7'))], { instance: 'far.example.com', shellInstance: 'example.social' })
    click(far.cards[0]!, '.row'); await answered()
    expect(fetchAbout).not.toHaveBeenCalled()
    expect(far.text('.follow')).toBeNull()
    expect(far.panel()!.querySelector('.who')!.getAttribute('href')).toBe('/@7@far.example.com')
  })

  it('a page that names no server: the choice stays with the server it was made on', async () => {
    signIn('me', 'example.social')
    const t = await page([post('1', who('7'))], { instance: '' })
    click(t.cards[0]!, '.row'); await answered()
    expect(t.text('.follow')).toBe('You follow each other.')
    const second = signIn('me', 'far.example.com')
    await answered()
    expect(second.fetchAbout).not.toHaveBeenCalled()
    expect(second.fetchRelationships).not.toHaveBeenCalled()
    expect(t.text('.follow')).toBeNull()
    expect(t.panel()!.querySelector('.who')!.getAttribute('href')).toBe('/@7@example.social')
  })

  describe('Bluesky', () => {
    // The real client and moderation over a fake agent. `covered`: the labelers the profile answer names.
    async function choose({ labels = [], covered }: { labels?: ReturnType<typeof label>[]; covered?: string[] } = {}) {
      const view = { ...author(ALICE, labels), description: 'bio of alice', viewer: { knownFollowers: { count: 1, followers: [author(BOB)] } } }
      const client = blueskyClient(fakeAgent({ getProfile: vi.fn(async () => ({ data: view })) }), covered ? { covered } : {})
      vi.spyOn(client, 'fetchRelationships').mockImplementation(async (ids) => ids.map((id) => rel(id)))
      signInBluesky(client)
      const t = await page([await mappedPost(bskyPost())], { instance: '' })
      await _testOnlyVeilLoaded(); await flush()
      click(t.cards[0]!, '.row')
      const seen = () => ({ bio: t.text('.bio'), known: t.text('.known') !== null, blurred: t.panel()!.querySelector('img')!.classList.contains('blurred') })
      return { ...t, seen }
    }
    const COVERED = { bio: null, known: false, blurred: true }

    it('covers the profile until it is here and judged, then shows it', async () => {
      const t = await choose()
      await flush()
      expect(t.seen()).toEqual(COVERED)
      await answered()
      expect(t.seen()).toEqual({ bio: 'bio of alice', known: true, blurred: false })
      expect(t.text('.follow')).toBe('You follow each other.')
    })

    it('stays covered when the answer misses a labeler, though the post is checked', async () => {
      const t = await choose({ covered: [BSKY_LABELER] })
      await answered()
      expect(t.cards[0]!.shownAuthor).toMatchObject({ blurred: false })
      expect(t.seen()).toEqual(COVERED)
    })

    it('stays covered when a label covers the profile', async () => {
      const t = await choose({ labels: [label('!warn', BSKY_LABELER, ALICE)] })
      await answered()
      expect(t.seen()).toEqual(COVERED)
    })

    it('covers a profile that was shown when the reader\'s settings ask for another labeler', async () => {
      const t = await choose()
      await answered()
      const author = t.cards[0]!.shownAuthor!
      const panel = document.createElement('caribou-writer') as CaribouWriter
      panel.author = author
      document.body.append(panel)
      await answered()
      expect(panel.shadowRoot!.querySelector('.bio')).not.toBeNull()
      const extra = 'did:plc:anotherlabeler'
      setBlueskyReader(readerOf({ prefs: prefs({ labelers: [{ did: extra, labels: {} }] }), defs: { ...DEFS, [extra]: [] } as never }))
      await flush()
      expect(t.panel()).toBeNull() // its card is covered too
      expect(panel.shadowRoot!.querySelector('.bio')).toBeNull()
      expect(panel.shadowRoot!.querySelector('.known')).toBeNull()
      expect(panel.shadowRoot!.querySelector('img')!.className).toContain('blurred')
    })
  })

  describe('the sheet on a small screen', () => {
    const sheet = () => document.querySelector('caribou-writer-sheet')
    async function open(hold?: () => void) {
      vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
      const t = await page([{ ...post('1', who('a')), url: 'https://example.social/@a/1' } as Status])
      const card = t.cards[0]!
      card.shadowRoot!.querySelector<HTMLElement>('[data-action="about"]')!.click()
      hold?.()
      await flush(50)
      return { ...t, card }
    }

    it('follows its card, and closes when the card goes', async () => {
      const { card } = await open()
      expect(sheet()).not.toBeNull()
      card.status = post('1', { ...who('a'), note: '<p>new bio</p>' }); await flush()
      expect(sheet()!.shadowRoot!.querySelector('caribou-writer')!.shadowRoot!.querySelector('.bio')!.textContent).toBe('new bio')
      card.remove(); await flush()
      expect(sheet()).toBeNull()
    })

    it.each<[string, (card: CaribouStatusCard) => void]>([
      ['the card is covered', (card) => { card.shownAuthor = null; card.dispatchEvent(new Event('caribou:shown-author', { bubbles: true })) }],
      ['the reader goes back', () => { window.dispatchEvent(new PopStateEvent('popstate')) }],
      ['the account changes', () => { signIn('other', 'example.social') }],
    ])('closes when %s', async (_name, act) => {
      const { card } = await open()
      expect(sheet()).not.toBeNull()
      act(card); await flush()
      expect(sheet()).toBeNull()
    })

    it('does not open when the page or the account changed while its code loaded', async () => {
      await open(() => document.body.replaceChildren())
      expect(sheet()).toBeNull()
      document.body.replaceChildren()
      await open(() => { signIn('other', 'example.social') })
      expect(sheet()).toBeNull()
    })
  })
})
