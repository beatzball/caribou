// "In this conversation" (README, same heading): what the thread tells the
// side bar, and who the reader chose there. Both sit in one app shell, so the
// shell is the key: the two pages of a route change never share a choice.
import { signal, type Signal } from '@preact/signals-core'
import { resourceNetwork, type Account, type Status } from '@beatzball/caribou-mastodon-client'
import type { ThreadPageCopy } from '@beatzball/caribou-state'
import { asksNoUnauthenticated, surfaceOf, uiOf } from './_bluesky-moderation.js'
import { avatarShape } from './_network.js'
import { findShell } from './_shell.js'

/** The author a card shows now; null while it shows no post (hidden, covered). */
export interface ShownAuthor { account: Account; blurred: boolean }

/** What the panel about a writer needs of a post card (`caribou-status-card`). */
export interface WriterCard extends HTMLElement {
  status: Status | null
  shownAuthor: ShownAuthor | null
  /** The server the post's ids are of (a bare host). */
  readonly server: string
}

/** A card sends it when its `shownAuthor` changes, and when it left the page. */
export const SHOWN_AUTHOR = 'caribou:shown-author'

/**
 * Tells what the card shows from now on, and null, once, when it does not
 * show this post any more. Returns what ends it.
 */
export function followCard(card: WriterCard, tell: (author: ShownAuthor | null) => void): () => void {
  const id = card.status?.id
  const read = () => {
    const author = card.isConnected && card.status?.id === id ? card.shownAuthor : null
    if (!author) stop()
    tell(author)
  }
  const stop = () => card.removeEventListener(SHOWN_AUTHOR, read)
  card.addEventListener(SHOWN_AUTHOR, read)
  return stop
}

export interface Person {
  id: string
  name: string
  acct: string
  avatar: string
  shape: 'round' | ''
  network: 'mastodon' | 'bluesky'
  blurred: boolean
  /** Which posts of the conversation are theirs, counted from 0. */
  posts: number[]
  started: boolean
}

export interface Conversation {
  people: Person[]
  posts: number
  /** Why replies may be missing, in words for the reader; null when none are known to be. */
  missing: string | null
}

export interface ConversationLink {
  /**
   * What the thread shows. Undefined until it says so, and on the server: the
   * server's list stands. Null when it shows no conversation (it loads, failed
   * or is gone): no list, never the server's again.
   */
  shown: Signal<Conversation | null | undefined>
  /** The account id of the chosen person. */
  chosen: Signal<string | null>
  /** The post whose writer the side bar is about: the reader chose it, or it is the thread's main post. */
  post: Signal<ChosenPost | null>
}

export interface ChosenPost {
  card: WriterCard
  /** What the card shows now, not a copy from the moment of the choice. */
  author: ShownAuthor
  /** The card's server at the choice: the author's id counts only there. */
  instance: string
  /** A thread's main post: the reader did not choose it. */
  main: boolean
  /** Chosen from a menu: the side bar says so to a screen reader. */
  say: boolean
}

const following = new WeakMap<ConversationLink, () => void>()

/** Puts a card's post in the side bar and marks the card. The bar follows the card until it is gone or covered. */
export function choosePost(link: ConversationLink, card: WriterCard | null, { main = false, say = false } = {}): void {
  following.get(link)?.()
  following.delete(link)
  link.post.peek()?.card.removeAttribute('data-chosen')
  const author = card?.shownAuthor
  if (!card || !author) {
    link.post.value = null
    return
  }
  if (!main) card.setAttribute('data-chosen', '')
  link.post.value = { card, author, instance: card.server, main, say }
  following.set(link, followCard(card, (now) => {
    if (now) link.post.value = { ...link.post.peek()!, author: now }
    else choosePost(link, null)
  }))
}

/** The width from which the shell shows the side bar (`caribou-app-shell`). */
export const SIDE_BAR = '(min-width: 1024px)'

const links = new WeakMap<Element, ConversationLink>()

/** The link of the shell around `el`; null outside a shell. Client only. */
export function conversationLink(el: Element): ConversationLink | null {
  const shell = findShell(el)
  if (!shell) return null
  let link = links.get(shell)
  if (!link) links.set(shell, link = { shown: signal(undefined), chosen: signal(null), post: signal(null) })
  return link
}

type Thread = Pick<ThreadPageCopy, 'focused' | 'ancestors' | 'descendants'>

export function threadPosts({ focused, ancestors, descendants }: Thread): Status[] {
  return [...ancestors, focused, ...descendants]
}

// The same rules as the card's first render, for the server's list.
function firstAuthor(s: Status, focused: boolean): ShownAuthor | null {
  if (!s.bluesky) return { account: s.account, blurred: false }
  const mod = s.bluesky.moderation
  const ui = uiOf(mod, surfaceOf(focused))
  if (!ui || ui.blur || ui.filter || asksNoUnauthenticated(s.account)) return null
  return { account: s.account, blurred: uiOf(mod, 'avatar')?.blur === true }
}

function hostOf(url: string | null | undefined): string {
  try { return new URL(url ?? '').host.toLowerCase() } catch { return '' }
}

// A Mastodon server keeps every reply only to its own posts; of the others it
// has what reached it. A count above the direct replies says so for any post.
// The server is named only when the first post is on screen and starts it.
function missingText(thread: Thread, instance: string, started: boolean): string | null {
  const { focused, ancestors, descendants } = thread
  const home = focused.bluesky ? '' : hostOf((ancestors[0] ?? focused).account.url)
  if (home && instance && home !== instance.toLowerCase()) {
    return started ? `This conversation started on ${home}. ${instance} may not have every reply.` : 'Some replies may be missing.'
  }
  const direct = descendants.filter((s) => s.inReplyToId === focused.id).length
  return (focused.repliesCount ?? 0) > direct ? 'Some replies are not here.' : null
}

/**
 * The people of a thread, in the order they first wrote. `authorOf` says
 * whose post each card shows now; without it, the server's first render.
 */
export function conversationOf(
  thread: Thread, instance: string, authorOf?: (s: Status) => ShownAuthor | null,
): Conversation {
  const posts = threadPosts(thread)
  const people = new Map<string, Person>()
  let at = 0
  posts.forEach((s, i) => {
    const by = authorOf ? authorOf(s) : firstAuthor(s, s === thread.focused)
    if (!by) return
    const { account, blurred } = by
    let person = people.get(account.id)
    if (!person) {
      people.set(account.id, person = {
        id: account.id, name: account.displayName || account.username, acct: account.acct,
        avatar: account.avatarStatic || account.avatar, shape: avatarShape(account), network: resourceNetwork(account), blurred, posts: [],
        started: i === 0 && !s.inReplyToId,
      })
    }
    person.blurred ||= blurred
    person.posts.push(at++)
  })
  const list = [...people.values()]
  return { people: list, posts: at, missing: missingText(thread, instance, list.some((p) => p.started)) }
}

export function postCount(n: number): string {
  return n === 1 ? '1 post' : `${n} posts`
}
