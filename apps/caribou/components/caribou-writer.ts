// About the writer of a post: who they are, if the reader follows them, and
// who the reader knows that follows them. In the side bar, and in a sheet on
// a small screen (`caribou-writer-sheet.ts`). README, "The writer". Loaded on
// the first choice.
import { LitElement, css, html, nothing, type PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { unsafeHTML } from 'lit/directives/unsafe-html.js'
import { effect } from '@preact/signals-core'
import DOMPurify from 'dompurify'
import { PURIFY_OPTS, installPurifyHooks } from '@beatzball/caribou-mastodon-client/sanitize-opts'
import { resourceNetwork, type AccountAbout, type CaribouClient, type Relationship, type Status } from '@beatzball/caribou-mastodon-client'
import {
  activeClient, activeUser, activeUserKey, createKeepAlive, isOwnAccount, loadRelationship, ownerGeneration,
  relationshipCache, relationshipFor, relationshipKnown,
} from '@beatzball/caribou-state'
import { personUi } from './_account-row.js'
import { uiOf } from './_bluesky-moderation.js'
import { avatarShape } from './_network.js'
import { accountPath } from './_profile-path.js'
import { readerClientFor } from './_shell.js'
import { boxReset, mastodonLinkText } from './_shared-styles.js'
import { spaClick } from './_spa-link.js'

installPurifyHooks(DOMPurify)

/** A reader who steps through posts asks for the one they stop on. */
export const WAIT_MS = 300

// Emptied when the active account changes.
const kept = createKeepAlive<AccountAbout>(50)

function followText(rel: Relationship): string {
  if (rel.blocking) return 'You block this account.'
  if (rel.muting) return 'You muted this account.'
  if (rel.requested) return 'You asked to follow them.'
  if (rel.following) return rel.followedBy ? 'You follow each other.' : 'You follow them.'
  return rel.followedBy ? 'They follow you. You do not follow them.' : 'You do not follow them.'
}

// A name the reader's moderation hides or covers is only counted.
function knownText({ accounts, total }: AccountAbout['known']): string | null {
  if (total < 1) return null
  const names = accounts.filter((a) => { const ui = personUi(a); return !ui.hide && ui.cover === null })
    .slice(0, 2).map((a) => a.displayName || a.username)
  const others = Math.max(total, names.length) - names.length
  if (names.length === 0) return `Followed by ${total === 1 ? '1 person' : `${total} people`} you follow.`
  if (others > 0) names.push(others === 1 ? '1 other' : `${others} others`)
  const last = names.pop()!
  return `Followed by ${names.length ? `${names.join(', ')} and ` : ''}${last}${others > 0 ? ' you follow' : ', who you follow'}.`
}

@customElement('caribou-writer')
export class CaribouWriter extends LitElement {
  static override styles = [boxReset, mastodonLinkText, css`
    :host { display: block; }
    section { padding-top: var(--space-3); overflow-wrap: anywhere; }
    h2 { margin: 0 0 var(--space-2); font-size: 1em; color: var(--fg-0); }
    .who { display: flex; align-items: center; gap: var(--space-2); min-height: 44px; color: inherit; text-decoration: none; }
    .who:hover .name { text-decoration: underline; }
    .who:focus-visible, .bio a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: var(--radius-sm); }
    .face { flex: none; overflow: hidden; display: block; }
    img { display: block; width: 44px; height: 44px; border-radius: var(--radius-md); object-fit: cover; background: var(--bg-2); }
    img.round { border-radius: 50%; }
    img.blurred { filter: blur(6px); }
    .text { min-width: 0; }
    .name { display: block; font-weight: 600; color: var(--fg-0); }
    .acct { display: block; color: var(--fg-muted); font-size: 0.875em; }
    .bio { margin-top: var(--space-2); color: var(--fg-1); }
    .bio a { color: var(--accent); }
    .bio p { margin: 0 0 var(--space-2); }
    .line { margin: var(--space-2) 0 0; color: var(--fg-muted); font-size: 0.875em; }
  `]

  @property({ attribute: false }) status: Status | null = null
  /** The server the post came from (a bare host). */
  @property() instance = ''

  @state() private about: AccountAbout | null = null
  @state() private rel: Relationship | undefined = undefined
  @state() private failed = false

  private timer: ReturnType<typeof setTimeout> | undefined
  // Each question has a number; an answer to an earlier one is dropped.
  private asked = 0
  private stop: (() => void) | null = null

  override connectedCallback() {
    super.connectedCallback()
    let user: string | null | undefined
    this.stop = effect(() => {
      const now = activeUserKey.value
      const client = this.client()
      // Read here too: with no post yet, the line below reads no cache, and
      // the effect would never hear of an answer.
      void relationshipCache.value
      this.rel = client && this.status ? relationshipFor(this.status.account.id, client.userKey) : undefined
      if (user !== undefined && user !== now) this.ask()
      user = now
    })
  }

  override disconnectedCallback() {
    this.stop?.()
    this.stop = null
    this.cancel()
    super.disconnectedCallback()
  }

  private cancel() {
    clearTimeout(this.timer)
    this.asked++
  }

  // The reader's client, when the account's id means something to it: on
  // Mastodon only on the server the post came from.
  private client(): CaribouClient | null {
    if (!this.status) return null
    const client = activeClient.value
    if (!client || client.capabilities.network !== resourceNetwork(this.status)) return null
    return resourceNetwork(this.status) === 'bluesky' || !this.instance ? client : readerClientFor(this.instance)
  }

  // The server the account's short name is of. A page of the reader's own
  // server may not say it.
  private get host(): string {
    return this.instance || (this.client() && activeUser.value?.server) || ''
  }

  private get own(): boolean {
    const user = activeUser.value
    return !!user && !!this.status && this.client() !== null && isOwnAccount(user, this.status.account)
  }

  protected override willUpdate(changed: PropertyValues<this>) {
    const before = changed.get('status')
    if ((changed.has('status') && before?.account.id !== this.status?.account.id) || changed.has('instance')) this.ask()
  }

  private ask() {
    this.cancel()
    const client = this.client()
    const id = this.status?.account.id
    this.about = null
    this.failed = false
    this.rel = client && id ? relationshipFor(id, client.userKey) : undefined
    if (!client || !id || this.own) return
    this.about = kept.get(id) ?? null
    if (this.about && relationshipKnown(this.rel)) return
    this.timer = setTimeout(() => void this.load(client, id), WAIT_MS)
  }

  private async load(client: CaribouClient, id: string) {
    const mine = this.asked
    const generation = ownerGeneration()
    const [about, rel] = await Promise.all([
      this.about ?? client.fetchAbout(id).catch(() => null),
      relationshipKnown(this.rel) ? this.rel : loadRelationship(id, { clientSource: () => client }),
    ])
    if (generation !== ownerGeneration()) return
    if (about) kept.set(id, about)
    if (mine !== this.asked) return
    this.about = about
    this.failed = !rel
  }

  override render() {
    if (!this.status) return nothing
    const { status, about, rel, own } = this
    const account = about?.account ?? status.account
    const name = account.displayName || account.username
    const mod = account.bluesky?.moderation
    const view = account.bluesky ? uiOf(mod, 'profileView') : null
    const bio = account.bluesky && (!view || view.blur || view.filter) ? '' : account.note
    const blurred = uiOf(mod ?? status.bluesky?.moderation, 'avatar')?.blur === true
    const { host } = this
    const acct = account.bluesky || account.acct.includes('@') || !host ? account.acct : `${account.acct}@${host}`
    const known = about && !own ? knownText(about.known) : null
    return html`<section aria-labelledby="title">
      <h2 id="title">The writer</h2>
      <a class="who" href=${accountPath(account, host)} @click=${spaClick}>
        <span class="face"><img class=${`${avatarShape(account)}${blurred ? ' blurred' : ''}`.trim() || nothing} src=${account.avatarStatic || account.avatar} alt="" width="44" height="44" decoding="async" /></span>
        <span class="text"><span class="name">${name}</span><span class="acct">@${acct}</span></span>
      </a>
      ${bio ? html`<div class="bio">${unsafeHTML(DOMPurify.sanitize(bio, PURIFY_OPTS) as unknown as string)}</div>` : nothing}
      ${own ? html`<p class="line">This is you.</p>`
        : relationshipKnown(rel) ? html`<p class="line follow">${followText(rel)}</p>`
        : this.failed ? html`<p class="line follow">Caribou could not read if you follow them.</p>` : nothing}
      ${known ? html`<p class="line known">${known}</p>` : nothing}
    </section>`
  }
}
