import { LitElement, html, css, nothing, type TemplateResult } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { repeat } from 'lit/directives/repeat.js'
import { effect } from '@preact/signals-core'
import {
  fetchFollowsPublic, lookupAccountPublic, type Account, type CaribouClient, type FollowsKind,
} from '@beatzball/caribou-mastodon-client'
import {
  activeClient, activeUser, loadRelationships, ownerGeneration, relationshipCache,
} from '@beatzball/caribou-state'
import { accountRowStyles, personUi, renderAccountRow } from './_account-row.js'
import { NO_UNAUTHENTICATED_NOTE, blueskyDecisionSettled } from './_bluesky-moderation.js'
import { didOfUserKey, rendersBluesky, routeOf } from './_bluesky-route.js'
import { httpUrl } from './_http-url.js'
import { handleParts } from './_post-route.js'
import { resolveAccount } from './_resolve-account.js'
import { profileTitleName } from './_route-title.js'
import { boxReset, noScriptText } from './_shared-styles.js'
import { spaClick } from './_spa-link.js'
import './caribou-auth-required.js'
import './caribou-button.js'
import './caribou-tabs.js'

const LIMIT = 40

interface Page { accounts: Account[]; hidden: number; nextCursor: string | null }
interface Loaded {
  account: Account
  accounts: Account[]
  /** Accounts left out because they asked to be seen only signed in. */
  hidden: number
  nextCursor: string | null
  /** The server the ids and the accts belong to; '' for Bluesky. */
  host: string
  signedIn: boolean
  more: (cursor: string) => Promise<Page>
}

// `pending` is the server's render and the first client one: neither knows
// yet who is reading.
type List =
  | { kind: 'pending' }
  | { kind: 'ok'; data: Loaded }
  | { kind: 'hidden' | 'missing' | 'failed' | 'refused' | 'no-reader' }

const own = (list: Account[] & { nextCursor: string | null }): Page =>
  ({ accounts: [...list], hidden: 0, nextCursor: list.nextCursor })

/**
 * The accounts that follow an account, or that it follows (README,
 * "Follower lists"). The browser reads it, as it does a search: a reader
 * signed in on the account's network through their own client; anyone else
 * with no token, from the account's server or the public AppView.
 */
@customElement('caribou-follow-list')
export class CaribouFollowList extends LitElement {
  static override styles = [boxReset, accountRowStyles, noScriptText, css`
    :host { display: block; }
    header { padding: 0 var(--space-3) var(--space-3); }
    h1 { font-size: 1.25rem; margin: 0; color: var(--fg-0); }
    header a, .notice a { color: var(--accent); overflow-wrap: anywhere; }
    .notice { margin: 0; padding: var(--space-4) var(--space-3); color: var(--fg-muted); }
    .notice caribou-button { margin-inline-start: var(--space-2); }
    :is(.list, li, .notice):focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  `]

  /** The handle segment of the address: `alice@example.social`, a Bluesky handle or DID, or `me`. */
  @property() handle = ''
  @property() kind: FollowsKind = 'followers'
  /** The server a reader who is not signed in asks; empty when none is known. */
  @property() instance = ''
  /** The public AppView, for a Bluesky account. */
  @property() appview = ''

  @state() private list: List = { kind: 'pending' }
  @state() private moreLoading = false
  @state() private moreFailed = false

  // Only the newest load may change the list.
  private seq = 0
  private disposers: (() => void)[] = []

  override connectedCallback() {
    super.connectedCallback()
    if (this.hasUpdated) this.bind()
  }

  protected override firstUpdated() {
    this.bind()
  }

  override disconnectedCallback() {
    for (const d of this.disposers.splice(0)) d()
    this.seq++
    super.disconnectedCallback()
  }

  private bind() {
    // Runs now, and again as the new reader after a change of account.
    this.disposers.push(effect(() => {
      void activeClient.value
      queueMicrotask(() => { if (this.isConnected) void this.load() })
    }))
    // The follow buttons and a Bluesky row's cover (the veil).
    this.disposers.push(effect(() => {
      void relationshipCache.value
      blueskyDecisionSettled(null, activeClient.value)
      this.requestUpdate()
    }))
  }

  private async load(): Promise<void> {
    const seq = ++this.seq
    const generation = ownerGeneration()
    this.moreLoading = false
    this.moreFailed = false
    this.list = { kind: 'pending' }
    let list: List
    try {
      list = await this.read()
    } catch (err) {
      const { code, status } = err as { code?: string; status?: number }
      // A server that answers only its own readers.
      const refused = !activeClient.peek() && (code === 'unauthorized' || status === 403)
      list = { kind: refused ? 'refused' : code === 'not_found' ? 'missing' : 'failed' }
    }
    if (seq !== this.seq || generation !== ownerGeneration()) return
    this.list = list
    if (list.kind === 'ok' && list.data.signedIn) void loadRelationships(list.data.accounts.map((a) => a.id))
  }

  private async read(): Promise<List> {
    const { kind } = this
    const client = activeClient.peek()
    const user = activeUser.peek()
    const me = this.handle === 'me'
    if (me && (!client || !user)) return { kind: 'no-reader' }
    const bluesky = me ? rendersBluesky(client) : routeOf(this.handle).network === 'bluesky'
    if (client && user && rendersBluesky(client) === bluesky) {
      const host = bluesky ? '' : user.server ?? ''
      const name = !me ? this.handle : bluesky ? didOfUserKey(user.userKey) : user.userKey
      const account = await this.lookup(client, bluesky ? name : this.nameOn(host, name))
      if (!account) return { kind: 'missing' }
      const more = async (cursor?: string) =>
        own(await client.fetchFollows(account.id, kind, { limit: LIMIT, ...(cursor ? { cursor } : {}) }))
      return { kind: 'ok', data: { account, ...await more(), host, signedIn: true, more } }
    }
    if (bluesky) {
      if (!this.appview) return { kind: 'no-reader' }
      const { publicFollows } = await import('./_bluesky-public.js')
      const ask = (cursor?: string) => publicFollows(this.appview, this.handle, kind, { cursor })
      const first = await ask()
      if (first.kind === 'hidden') return first
      const more = async (cursor: string): Promise<Page> => {
        const next = await ask(cursor)
        // The account asked to be hidden since: nothing more of it is shown.
        return next.kind === 'ok' ? next : { accounts: [], hidden: 0, nextCursor: null }
      }
      return { kind: 'ok', data: { ...first, host: '', signedIn: false, more } }
    }
    const host = this.instance
    if (!host) return { kind: 'no-reader' }
    const account = await lookupAccountPublic(host, this.handle)
    const more = async (cursor?: string) =>
      own(await fetchFollowsPublic(host, account.id, kind, { limit: LIMIT, ...(cursor ? { cursor } : {}) }))
    return { kind: 'ok', data: { account, ...await more(), host, signedIn: false, more } }
  }

  // A bare name is an account on `instance`, which need not be the reader's
  // server: there it may be somebody else.
  private nameOn(host: string, name: string): string {
    return name.includes('@') || !this.instance || this.instance.toLowerCase() === host.toLowerCase()
      ? name : `${name}@${this.instance}`
  }

  private async lookup(client: CaribouClient, name: string): Promise<Account | null> {
    try {
      return await client.lookupAccount(name)
    } catch (err) {
      if ((err as { code?: string }).code !== 'not_found' || rendersBluesky(client)) throw err
      return resolveAccount(client, name)
    }
  }

  private loadMore = async (e: Event): Promise<void> => {
    if (this.list.kind !== 'ok' || this.moreLoading) return
    const { data } = this.list
    if (data.nextCursor === null) return
    const button = e.currentTarget as HTMLElement
    const seq = this.seq
    this.moreLoading = true
    this.moreFailed = false
    let page: Page | null = null
    try {
      page = await data.more(data.nextCursor)
    } catch { /* shown below, with a Retry */ }
    if (seq !== this.seq) return
    this.moreLoading = false
    if (!page) {
      this.moreFailed = true
      return
    }
    const have = new Set(data.accounts.map((a) => a.id))
    const added = page.accounts.filter((a) => !have.has(a.id))
    if (data.signedIn) void loadRelationships(added.map((a) => a.id))
    // The last page removes the button the reader pressed: focus goes to
    // the first new row, never to the page.
    const hadFocus = this.shadowRoot?.activeElement === button
    const before = this.renderRoot.querySelectorAll('li').length
    this.list = {
      kind: 'ok',
      data: { ...data, accounts: [...data.accounts, ...added], hidden: data.hidden + page.hidden, nextCursor: page.nextCursor },
    }
    await this.updateComplete
    if (!hadFocus || button.isConnected) return
    const rows = this.renderRoot.querySelectorAll('li')
    const target = rows[before] ?? rows[before - 1] ?? this.renderRoot.querySelector<HTMLElement>('.notice')
    target?.setAttribute('tabindex', '-1')
    target?.focus()
  }

  // The button goes away while the list loads. Focus stays in the list: on
  // the next Retry, or on what came in.
  private retry = async (e: Event) => {
    const hadFocus = this.shadowRoot?.activeElement === e.currentTarget
    await this.load()
    await this.updateComplete
    if (!hadFocus || this.shadowRoot?.activeElement) return
    const again = this.renderRoot.querySelector<HTMLElement>('caribou-button[data-action="retry"]')
    const target = again ?? this.renderRoot.querySelector<HTMLElement>('.list')
    if (!again) target?.setAttribute('tabindex', '-1')
    target?.focus()
  }

  override render() {
    const base = `/@${this.handle}`
    const account = this.list.kind === 'ok' ? this.list.data.account : undefined
    const ui = account && personUi(account)
    // A covered account is not named here either.
    const name = ui && !ui.hide && ui.cover === null ? profileTitleName(account) : undefined
    return html`
      <header>
        <h1>${this.kind === 'followers' ? 'Followers' : 'Following'}</h1>
        <a href=${base} @click=${spaClick}>${name ? `Back to ${name}` : 'Back to the profile'}</a>
      </header>
      <caribou-tabs label="Follower lists" fill>
        ${(['followers', 'following'] as const).map((k) => html`<a href=${`${base}/${k}`}
          aria-current=${k === this.kind ? 'page' : nothing} @click=${spaClick}>${k === 'followers' ? 'Followers' : 'Following'}</a>`)}
      </caribou-tabs>
      <div class="list">${this.renderList()}</div>
    `
  }

  private renderList(): TemplateResult {
    const { list } = this
    switch (list.kind) {
      case 'pending':
        return html`<p class="notice needs-script" role="status">Loading…</p>
          <p class="notice no-script">This list needs JavaScript.</p>`
      case 'no-reader':
        return html`<caribou-auth-required label="This list needs to know which server to ask."></caribou-auth-required>`
      case 'refused':
        return html`<caribou-auth-required label="This server shows its lists only to signed-in readers."></caribou-auth-required>`
      case 'hidden':
        return html`<p class="notice" role="status">${NO_UNAUTHENTICATED_NOTE}</p>`
      case 'missing':
        return html`<p class="notice" role="alert">Couldn't find this account.</p>`
      case 'failed':
        return html`<p class="notice" role="alert">Couldn't load this list.<caribou-button variant="secondary"
          data-action="retry" @click=${this.retry}>Retry</caribou-button></p>`
      case 'ok':
        return this.renderAccounts(list.data)
    }
  }

  private renderAccounts(data: Loaded): TemplateResult {
    const shown = data.accounts.map((a) => ({ a, ui: personUi(a) })).filter((x) => !x.ui.hide)
    return html`<div>
      ${shown.length > 0
        ? html`<ul>${repeat(shown, (x) => x.a.id, (x) => renderAccountRow(x.a, data, x.ui))}</ul>`
        : nothing}
      ${data.nextCursor !== null
        ? html`<div class="more-row">
            ${this.moreFailed ? html`<p class="notice" role="alert">Could not load more.</p>` : nothing}
            <caribou-button class="more" variant="secondary" ?loading=${this.moreLoading}
              @click=${this.loadMore}>${this.moreFailed ? 'Retry' : 'More people'}</caribou-button>
          </div>`
        : this.renderEnd(data)}
    </div>`
  }

  // What the end of the list leaves out. A Mastodon account can hide its
  // lists, and its server then answers an empty one, with the real count. A
  // server also knows only some followers of an account from elsewhere.
  private renderEnd(data: Loaded) {
    const { account } = data
    const followers = this.kind === 'followers'
    if (data.hidden > 0) {
      return html`<p class="notice" role="status">Some accounts are shown only to signed-in readers.</p>`
    }
    const count = account.bluesky ? 0 : (followers ? account.followersCount : account.followingCount)
    const home = handleParts(account.acct)?.host ?? ''
    const remote = !account.bluesky && home !== '' && home !== data.host.toLowerCase()
    const url = remote ? httpUrl(account.url) : undefined
    const there = url ? html` <a href=${url} rel="noopener noreferrer">Open the profile on ${home}</a>.` : nothing
    if (data.accounts.length === 0) {
      return count > 0
        ? html`<p class="notice" role="status">This list is not available here. The account may keep it private${
            remote ? `, or ${data.host} may not have it` : ''}.${there}</p>`
        : html`<p class="notice" role="status">${followers ? 'No followers yet.' : 'Not following anyone yet.'}</p>`
    }
    return remote && data.accounts.length < count
      ? html`<p class="notice">${data.host} does not know everyone on this list.${there}</p>`
      : nothing
  }
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-follow-list': CaribouFollowList }
}
