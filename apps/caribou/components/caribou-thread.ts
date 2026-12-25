import { noScriptText, readingHeading } from './_shared-styles.js'
import { LitElement, html, css, nothing, type PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { repeat } from 'lit/directives/repeat.js'
import { effect } from '@preact/signals-core'
import type { CaribouError, Status } from '@beatzball/caribou-mastodon-client'
import {
  activeClient, createKeepAlive, createThreadStore,
  type AsyncState, type PostedDetail, type ThreadContext, type ThreadPageCopy, type ThreadStore,
} from '@beatzball/caribou-state'
import './caribou-button.js'
import './caribou-status-card.js'
import { isCachedSnapshot } from './_page-cache.js'
import { findShell, isElsewhere, loadReaderViewFrom, readerClientFor } from './_shell.js'
import { isPostBy } from './_post-route.js'
import { currentBlueskyReader } from './_bluesky-moderation.js'
import { choosePost, conversationLink, conversationOf, type ConversationLink } from './_conversation.js'
import type { CaribouStatusCard } from './caribou-status-card.js'

const MAX_DEPTH = 3

// The stores of the threads the reader saw last. A store holds the order the
// reader saw — new replies at the end — which the server's copy does not, so
// a revisit paints that order again. Emptied when the active account changes.
// Keyed by `threadStoreKey`.
const stores = createKeepAlive<ThreadStore>(12)

/**
 * The key a kept thread store goes under (app README, "Bluesky views", #273).
 * A Bluesky copy's decision belongs to one reader (`viewerOf`), so a Bluesky
 * thread's store is kept per reader: the server's signed-out copy (reader
 * null) is never handed to a signed-in reader, whose cards would wait on it
 * for ever. A store read with no Bluesky reader keys by the id alone, as
 * before.
 */
export function threadStoreKey(statusId: string, reader: string | null): string {
  return reader === null ? statusId : `${reader} ${statusId}`
}

// A store with a half that failed is not kept: a revisit loads again.
function hasFailed(store: ThreadStore): boolean {
  return store.focused.peek().status === 'error' || store.context.peek().status === 'error'
}

const CONTEXT_FAILED = 'Could not load the rest of this thread.'

function postErrorText(error: CaribouError): string {
  return error.code === 'not_found'
    ? 'This post is not available. It may be deleted, or you may not have access to it.'
    : 'Could not load this post.'
}

// The reader a seeded thread's copies were read for: the one reader all the
// decisions name, null for a Mastodon thread or a signed-out copy. A cached
// page can mix the reader's copies (posts seen on Home) with the server's
// signed-out ones; that thread is not the reader's.
function seedReader({ focused, ancestors, descendants }: ThreadInitial): string | null {
  const reader = focused.bluesky?.viewerOf ?? null
  return [...ancestors, ...descendants].every((s) => (s.bluesky?.viewerOf ?? null) === reader) ? reader : null
}

export type ThreadInitial = ThreadPageCopy

interface ThreadItem {
  status: Status
  variant: 'ancestor' | 'focused' | 'descendant'
  // Indent level below the focused status; null for the focused status and
  // everything above it.
  depth: number | null
}

function depthMap(focusedId: string, descendants: Status[]): Map<string, number> {
  const byParent = new Map<string, Status[]>()
  for (const d of descendants) {
    const p = d.inReplyToId
    if (!p) continue
    if (!byParent.has(p)) byParent.set(p, [])
    byParent.get(p)!.push(d)
  }
  const depths = new Map<string, number>()
  function walk(id: string, depth: number) {
    for (const child of byParent.get(id) ?? []) {
      depths.set(child.id, Math.min(depth, MAX_DEPTH))
      walk(child.id, depth + 1)
    }
  }
  walk(focusedId, 1)
  return depths
}

// The instance returns descendants already in tree order (each reply after
// its parent), so the list keeps that order and only works out the indent.
// A reply whose parent is missing from the tree gets the deepest indent.
function threadItems({ focused, ancestors, descendants }: ThreadInitial): ThreadItem[] {
  const depths = depthMap(focused.id, descendants)
  return [
    ...ancestors.map((status): ThreadItem => ({ status, variant: 'ancestor', depth: null })),
    { status: focused, variant: 'focused', depth: null },
    ...descendants.map((status): ThreadItem => ({
      status, variant: 'descendant', depth: depths.get(status.id) ?? MAX_DEPTH,
    })),
  ]
}

@customElement('caribou-thread')
export class CaribouThread extends LitElement {
  static override styles = [readingHeading, noScriptText, css`
    :host { display: block; }
    ul { list-style: none; padding: 0; margin: 0; }
    /* A card hidden by a filter, a mute or a block takes its row with it. */
    li:has(> caribou-status-card[hidden]) { display: none; }
    .loading { padding: var(--space-4); color: var(--fg-muted); }
    .failed { display: flex; align-items: center; gap: var(--space-2); padding-inline-end: var(--space-4); }
    [role="alert"] { flex: 1; padding: var(--space-4); color: var(--danger); }
    /* The chosen person's posts (README, "In this conversation"). The others
       keep text the reader can read: the quiet text color, not opacity. Only
       pictures fade. The side bar is there from 1024px. */
    @media (min-width: 1024px) {
      li[data-part="other"] { --fg-0: var(--fg-muted); --fg-1: var(--fg-muted); --accent: var(--fg-muted); --caribou-picture: 0.35; }
      li[data-part="chosen"] { box-shadow: inset 3px 0 var(--accent); }
    }
    @media (min-width: 1024px) and (forced-colors: active) {
      li[data-part="chosen"] { outline: 2px solid Highlight; outline-offset: -2px; }
    }
    ul:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  `]

  // Attribute `statusid`.
  @property({ reflect: true }) statusId = ''
  // The author the page's address names, for a Mastodon thread this element
  // reads by itself: a post by anyone else is not the one asked for.
  @property() author = ''
  // The whole thread, fetched by the server. With it the element renders
  // every card on the server and makes no request of its own on mount.
  @property({ attribute: false }) initial: ThreadInitial | null = null

  // What the store holds. Until the store is wired — on the server, and in
  // the hydrating render, which must equal the server's — render() reads
  // `initial` instead.
  @state() private post: AsyncState<Status> = { status: 'idle' }
  @state() private context: AsyncState<ThreadContext> = { status: 'idle' }
  // The halves a Retry asked for again, each until it ends: its alert stays
  // empty and its button busy. A half that never failed only loads.
  @state() private retryingPost = false
  @state() private retryingContext = false

  // The person chosen in the side bar (`_conversation.ts`).
  @state() private chosen: string | null = null

  private link: ConversationLink | null = null
  private store: ThreadStore | null = null
  private dispose: (() => void) | null = null

  override connectedCallback() {
    super.connectedCallback()
    if (this.store) this.bind()
  }

  override disconnectedCallback() {
    this.dispose?.()
    this.dispose = null
    super.disconnectedCallback()
  }

  protected override willUpdate(changed: PropertyValues<this>) {
    // The page got the thread again in the background (`enterWithCache`).
    // A cached snapshot is what the store was filled from, so it adds
    // nothing (the same guard as in `caribou-timeline`).
    if (this.store && changed.has('initial') && this.initial && !isCachedSnapshot(this.initial)) {
      this.store.offer(this.initial)
      this.readForReader(this.initial)
    }
  }

  // The store is made here, not in connectedCallback: a server-rendered
  // element connects before its parent has hydrated and set `initial`, and
  // the server itself must never fill the module-level status cache.
  protected override firstUpdated() {
    const client = activeClient.value
    // A seeded store is for the reader its copies were read for; one this
    // element reads itself is for the active reader.
    const instance = this.instance
    // A Mastodon id is one server's own; an AT URI is global.
    const global = this.statusId.startsWith('at://')
    const elsewhere = !global && isElsewhere(instance)
    const id = global || !instance ? this.statusId : `${instance}/${this.statusId}`
    const key = threadStoreKey(id, this.initial ? seedReader(this.initial) : currentBlueskyReader(client))
    const kept = stores.get(key)
    if (kept && !hasFailed(kept)) {
      this.store = kept
      // A snapshot is what the store was filled from; data off the network
      // may hold new replies.
      if (this.initial && !isCachedSnapshot(this.initial)) {
        kept.offer(this.initial)
        this.readForReader(this.initial)
      }
      // A Mastodon thread the server could not read (a private post): the
      // reader's client is the only one that can bring its new replies, or
      // say that the post is gone.
      if (!this.initial && client?.capabilities.network === 'mastodon') void kept.readAgain()
    } else if (this.initial) {
      // A store seeded with the thread never touches the client, so a
      // signed-out reader gets a working thread too.
      this.store = createThreadStore(client!, this.statusId, { initial: this.initial, elsewhere })
      this.readForReader(this.initial)
    } else if (client) {
      this.store = createThreadStore(client, this.statusId, this.author
        ? { accept: (post) => isPostBy(this.author, post, instance), elsewhere } : { elsewhere })
      void this.store.load()
    } else {
      return
    }
    stores.set(key, this.store)
    if (this.isConnected) this.bind()
  }

  // The server the page data came from.
  private get instance(): string {
    return findShell(this)?.getAttribute('instance') ?? ''
  }

  // The server fetched the thread without the reader's token, so it has none
  // of the reader's filters, and misses the replies only the reader may see.
  // Ask again for the reader's copy, when their account is on that server.
  private readForReader({ focused, ancestors, descendants, source, contextFailed }: ThreadInitial) {
    // The reader's client read this copy itself.
    if (source !== undefined && !contextFailed) return
    loadReaderViewFrom(this.instance, [...ancestors, focused, ...descendants])
    if (!focused.bluesky && readerClientFor(this.instance)) void this.store!.readAsReader()
  }

  private bind() {
    const store = this.store!
    this.dispose?.()
    // A reply the reader sends from this page shows here.
    const onPosted = (e: Event) => {
      const { status, userKey } = (e as CustomEvent<PostedDetail>).detail
      store.addOwn(status, userKey)
    }
    window.addEventListener('caribou:posted', onPosted)
    const stop = effect(() => {
      this.post = store.focused.value
      this.context = store.context.value
      if (this.post.status !== 'loading') this.retryingPost = false
      if (this.context.status !== 'loading') this.retryingContext = false
    })
    const link = this.link = conversationLink(this)
    const stopChoice = effect(() => { this.chosen = link?.chosen.value ?? null })
    void this.tellPeople()
    this.dispose = () => {
      stopChoice()
      if (link) {
        link.shown.value = link.chosen.value = null
        choosePost(link, null)
      }
      window.removeEventListener('caribou:posted', onPosted)
      stop()
    }
  }

  protected override updated(changed: PropertyValues) {
    if (this.store && (changed.has('post') || changed.has('context'))) void this.tellPeople()
  }

  // The side bar lists the people of the posts on screen, so a post that is
  // hidden or covered names nobody there. Told once every card has drawn.
  private telling = false
  private tellPeople = async () => {
    if (this.telling) return
    this.telling = true
    const cards = () => [...this.renderRoot.querySelectorAll<CaribouStatusCard>('ul > li > caribou-status-card')]
    await Promise.all(cards().map((card) => card.updateComplete))
    this.telling = false
    const { link, post, context } = this
    if (!link || !this.dispose) return // moved off the page
    if (post.status !== 'ready') {
      link.shown.value = link.chosen.value = null
      choosePost(link, null)
      return
    }
    // The side bar is about the main post until the reader chooses another,
    // also when its replies cannot load.
    const main = cards().find((card) => card.status?.id === post.data.id)
    if (main && !link.post.peek()) choosePost(link, main, { main: true })
    // Not whole: no list, and no choice without one.
    if (context.status !== 'ready') {
      link.shown.value = link.chosen.value = null
      return
    }
    // Read again: a reply may have come meanwhile. One not drawn yet tells us itself.
    const authors = new Map(cards().map((card) => [card.status?.id, card.shownAuthor]))
    const shown = conversationOf({ focused: post.data, ...context.data }, this.instance, (s) => authors.get(s.id) ?? null)
    link.shown.value = shown
    // Fewer than two people is no list, so no choice either.
    if (shown.people.length < 2 || !shown.people.some((p) => p.id === link.chosen.peek())) link.chosen.value = null
  }

  // The Retry button goes when its half of the thread comes. Focus on it must
  // not fall to the page; a reader who moved on meanwhile keeps their place.
  protected override update(changed: PropertyValues<this>) {
    const focused = this.shadowRoot?.activeElement
    const button = focused?.matches('[data-action="retry"]') ? focused : null
    super.update(changed)
    if (!button || button.isConnected) return
    const list = this.renderRoot.querySelector('ul')
    list?.setAttribute('tabindex', '-1')
    list?.focus({ preventScroll: true })
  }

  private onRetry = () => {
    const store = this.store
    if (!store) return
    // The server's own read failed, and no account here may ask that server
    // by its ids: the page has to ask again. Or the account changed: the
    // store's client is the earlier account's.
    if (store.isStale() || this.initial && !readerClientFor(this.instance)) {
      window.location.reload()
      return
    }
    const failedPost = store.focused.peek().status === 'error'
    const failedContext = store.context.peek().status === 'error'
    void store.load()
    this.retryingPost ||= failedPost
    this.retryingContext ||= failedContext
  }

  // The alert is empty while a Retry runs, so the same message is announced
  // again when it fails again (as in `caribou-timeline`).
  private renderFailed(text: string, busy: boolean) {
    return html`<div class="failed"><div role="alert">${text}</div>
      <caribou-button variant="secondary" data-action="retry" ?loading=${busy}
        @click=${this.onRetry}>Retry</caribou-button></div>`
  }

  // What stands in for a half of the thread that is not ready.
  private renderPending(
    part: AsyncState<unknown>, retrying: boolean, loading: string, failed: (error: CaribouError) => string,
  ) {
    if (part.status === 'ready') return nothing
    if (part.status === 'error') return this.renderFailed(failed(part.error), false)
    return retrying ? this.renderFailed('', true) : html`<div class="loading">${loading}</div>`
  }

  // The server's render of a thread whose context it could not read, and the
  // first client render: the browser may still get it.
  private renderContextLater() {
    return html`<div class="loading needs-script">Loading the rest of the thread…</div>
      <p class="loading no-script">${CONTEXT_FAILED}</p>`
  }

  override render() {
    const post: AsyncState<Status> = this.post.status === 'idle' && this.initial
      ? { status: 'ready', data: this.initial.focused } : this.post
    const context: AsyncState<ThreadContext> = this.context.status === 'idle' && this.initial
      ? { status: 'ready', data: this.initial } : this.context
    const later = this.context.status === 'idle' && this.initial?.contextFailed === true
    if (post.status !== 'ready') {
      return html`<div><h1 class="reading-heading">Thread</h1>${this.renderPending(post, this.retryingPost, 'Loading…', postErrorText)}${
        // The page's words for a post nobody could read: where else it may be.
        post.status === 'error' ? html`<slot name="failed"></slot>` : nothing}</div>`
    }
    const { ancestors, descendants } = context.status === 'ready' ? context.data : { ancestors: [], descendants: [] }
    const thread: ThreadInitial = { focused: post.data, ancestors, descendants }
    // `repeat` keys each row by status id, so a reply that arrives later
    // moves the existing rows instead of rebuilding them; only the indent
    // of a row changes when its depth does.
    return html`
      <div>
        <h1 class="reading-heading">Thread</h1>
        <ul @caribou:shown-author=${this.tellPeople}>
          ${repeat(threadItems(thread), (item) => item.status.id, ({ status, variant, depth }) => html`<li
            data-depth=${depth ?? nothing}
            data-part=${this.chosen === null ? nothing : status.account.id === this.chosen ? 'chosen' : 'other'}
            style=${depth === null ? nothing : `margin-inline-start:calc(var(--space-4) * ${depth})`}
            ><caribou-status-card variant=${variant} data-id=${status.id} data-depth=${depth ?? nothing}
              filter-context="thread" .status=${status}></caribou-status-card
          ></li>`)}
        </ul>
        ${later ? this.renderContextLater()
          : this.renderPending(context, this.retryingContext, 'Loading the rest of the thread…', () => CONTEXT_FAILED)}
      </div>
    `
  }
}
