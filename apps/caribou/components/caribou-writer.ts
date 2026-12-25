// About the writer of a post: who they are, if the reader follows them, and
// who the reader knows that follows them. In the side bar, and in a sheet on
// a small screen (`caribou-writer-sheet.ts`). README, "The writer". Loaded on
// the first choice.
import { LitElement, css, html, nothing, type PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { keyed } from 'lit/directives/keyed.js'
import { unsafeHTML } from 'lit/directives/unsafe-html.js'
import { effect } from '@preact/signals-core'
import DOMPurify from 'dompurify'
import { PURIFY_OPTS, installPurifyHooks } from '@beatzball/caribou-mastodon-client/sanitize-opts'
import { resourceNetwork, type Account, type AccountAbout, type CaribouClient, type Relationship } from '@beatzball/caribou-mastodon-client'
import {
  activeClient, activeUser, activeUserKey, createKeepAlive, isOwnAccount, loadRelationship, loadRelationships, ownerGeneration,
  relationshipCache, relationshipFor, relationshipKnown,
} from '@beatzball/caribou-state'
import { personUi } from './_account-row.js'
import { blueskyDecisionSettled, currentBlueskyReader, profileDecision } from './_bluesky-moderation.js'
import type { ShownAuthor } from './_conversation.js'
import { avatarShape } from './_network.js'
import { accountPath } from './_profile-path.js'
import { readerClientFor } from './_shell.js'
import './caribou-note.js'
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

// Of these the reader's server says if they are muted, before they are named.
const NAMES_FROM = 10

function mayName(a: Account, userKey: CaribouClient['userKey']): boolean {
  if (a.bluesky) { const ui = personUi(a); return !ui.hide && ui.cover === null }
  const rel = relationshipFor(a.id, userKey)
  return relationshipKnown(rel) && !rel!.muting && !rel!.blocking
}

// A person the reader muted or blocked, or whom their moderation hides or
// covers, is only counted.
function knownText({ accounts, total }: AccountAbout['known'], userKey: CaribouClient['userKey']): string | null {
  if (total < 1) return null
  const names = accounts.filter((a) => mayName(a, userKey))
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

  /** What the post's card shows now. */
  @property({ attribute: false }) author: ShownAuthor | null = null
  /** The server the author's id is of (a bare host). Empty: not known, so nothing is asked. */
  @property() instance = ''

  @state() private about: AccountAbout | null = null
  @state() private rel: Relationship | undefined = undefined
  @state() private failed = false
  // The names of "Followed by" follow a mute.
  @state() private rels: unknown = null
  // The Bluesky profile's decision is complete for this reader.
  @state() private settled = false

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
      this.rels = relationshipCache.value
      this.rel = client && this.author ? relationshipFor(this.author.account.id, client.userKey) : undefined
      // The reader's moderation settings are signals too.
      this.syncSettled()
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

  private syncSettled() {
    const client = activeClient.value
    const profile = this.about?.account?.bluesky
    this.settled = blueskyDecisionSettled(
      profile ? { viewerOf: currentBlueskyReader(client), moderation: profile.moderation ?? null } : null, client)
  }

  // The reader's client, when the account's id means something to it: on
  // Mastodon only on the server the post came from.
  private client(): CaribouClient | null {
    const client = activeClient.value
    if (!this.author) return null
    const network = resourceNetwork(this.author.account)
    if (!client || client.capabilities.network !== network) return null
    return network === 'bluesky' ? client : readerClientFor(this.instance)
  }

  private get own(): boolean {
    const user = activeUser.value
    return !!user && !!this.author && this.client() !== null && isOwnAccount(user, this.author.account)
  }

  protected override willUpdate(changed: PropertyValues<this>) {
    const before = changed.get('author')
    if ((changed.has('author') && before?.account.id !== this.author?.account.id) || changed.has('instance')) this.ask()
    // `about` is not a signal, so the effect does not see it change.
    this.syncSettled()
  }

  private ask() {
    this.cancel()
    const client = this.client()
    const id = this.author?.account.id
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
    const names = (about?.known.accounts ?? []).slice(0, NAMES_FROM)
      .filter((a) => !a.bluesky && !relationshipKnown(relationshipFor(a.id, client.userKey))).map((a) => a.id)
    if (names.length) await loadRelationships(names, { clientSource: () => client })
    if (generation !== ownerGeneration()) return
    if (about) kept.set(id, about)
    if (mine !== this.asked) return
    this.about = about
    this.failed = !rel
  }

  override render() {
    if (!this.author) return nothing
    const { about, rel, own, instance } = this
    const written = this.author.account
    const profile = about?.account ?? null
    const client = this.client()
    // Bluesky: the same rules as the profile page. Until the profile is here
    // and judged, it counts as covered: no bio, no clear picture, no "Followed
    // by". With nothing to ask, only what the card shows.
    const bluesky = resourceNetwork(written) === 'bluesky'
    const decision = profile?.bluesky ? profileDecision(profile, client?.userKey ?? null, currentBlueskyReader(client), this.settled) : null
    const open = !bluesky || decision?.covered === false
    const account = open && profile ? profile : written
    const name = account.displayName || account.username
    const blurred = this.author.blurred || (decision ? decision.blurAvatar : bluesky && client !== null && !own)
    const bio = open ? account.note : ''
    const acct = bluesky || account.acct.includes('@') || !instance ? account.acct : `${account.acct}@${instance}`
    const known = about && client && !own && open ? knownText(about.known, client.userKey) : null
    // On Mastodon only once the relationship is known: it has the note that is there now.
    const noted = !own && (bluesky || relationshipKnown(rel)) ? client : null
    return html`<section aria-labelledby="title">
      <h2 id="title">The writer</h2>
      <a class="who" href=${accountPath(account, instance)} @click=${spaClick}>
        <span class="face"><img class=${`${avatarShape(account)}${blurred ? ' blurred' : ''}`.trim() || nothing} src=${account.avatarStatic || account.avatar} alt="" width="44" height="44" decoding="async" /></span>
        <span class="text"><span class="name">${name}</span><span class="acct">@${acct}</span></span>
      </a>
      ${bio ? html`<div class="bio">${unsafeHTML(DOMPurify.sanitize(bio, PURIFY_OPTS) as unknown as string)}</div>` : nothing}
      ${own ? html`<p class="line">This is you.</p>`
        : relationshipKnown(rel) ? html`<p class="line follow">${followText(rel)}</p>`
        : this.failed ? html`<p class="line follow">Caribou could not read if you follow them.</p>` : nothing}
      ${known ? html`<p class="line known">${known}</p>` : nothing}
      ${noted ? keyed(`${noted.userKey} ${account.id}`, html`<caribou-note .client=${noted} accountid=${account.id} name=${name}></caribou-note>`) : nothing}
    </section>`
  }
}
