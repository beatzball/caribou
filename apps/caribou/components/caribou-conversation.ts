// "In this conversation": who wrote in the thread beside it. The rules are in
// the README, same heading.
import { LitElement, css, html, nothing, type PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { effect } from '@preact/signals-core'
import { activeUser, type ThreadPageCopy, type UserSession } from '@beatzball/caribou-state'
import { conversationLink, conversationOf, postCount, type Conversation, type ConversationLink, type Person } from './_conversation.js'
import { networkOf } from './_network.js'
import { findShell } from './_shell.js'
import { popoverShows } from './_open-popovers.js'
import { isTypingTarget } from './_shortcuts.js'
import { boxReset, noScriptText } from './_shared-styles.js'

/** A long thread shows this many people first. */
export const FIRST_PEOPLE = 8
/** A longer thread has no row of marks: they would not fit. */
const MAX_MARKS = 20

@customElement('caribou-conversation')
export class CaribouConversation extends LitElement {
  static override styles = [boxReset, noScriptText, css`
    :host { display: block; }
    /* The names wait with the posts they are from (server/lib/reader-veil-head.ts). */
    aside { visibility: var(--caribou-reader-veil, visible); }
    :host([live]) aside { visibility: visible; }
    h2 { margin: 0 0 var(--space-1); font-size: 1em; color: var(--fg-0); }
    p { margin: 0 0 var(--space-2); color: var(--fg-muted); font-size: 0.875em; overflow-wrap: anywhere; }
    p.missing { margin: var(--space-2) 0 0; }
    ul { list-style: none; margin: 0; padding: 0; }
    button {
      display: flex; align-items: flex-start; gap: var(--space-2); width: 100%; min-height: 44px;
      padding: var(--space-2); background: transparent; border: 1px solid transparent;
      border-radius: var(--radius-md); color: var(--fg-1); font: inherit; text-align: start; cursor: pointer;
    }
    button:hover { background: var(--bg-1); }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    button[aria-pressed="true"] { background: var(--bg-2); border-color: var(--accent); }
    button.all { align-items: center; color: var(--accent); }
    img { flex: none; width: 28px; height: 28px; border-radius: var(--radius-sm); object-fit: cover; background: var(--bg-2); }
    img.round { border-radius: 50%; }
    .face { flex: none; display: block; overflow: hidden; }
    img.blurred { filter: blur(4px); }
    .text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .name { display: block; color: var(--fg-0); }
    .count { display: block; color: var(--fg-muted); font-size: 0.875em; }
    .marks { display: flex; gap: 3px; margin-top: var(--space-1); align-items: center; height: 12px; }
    .marks i { width: 6px; height: 6px; border-radius: 2px; background: var(--fg-muted); }
    .marks i.theirs { height: 12px; background: var(--accent); }
    @media (forced-colors: active) {
      .marks i { background: GrayText; forced-color-adjust: none; }
      .marks i.theirs { background: Highlight; }
      button[aria-pressed="true"] { border-color: Highlight; }
    }
    .vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    button:disabled { cursor: default; }
  `]

  /** The server's copy of the thread, for the first paint. */
  @property({ attribute: false }) thread: ThreadPageCopy | null = null
  /** The server the copy came from (a bare host). */
  @property() instance = ''

  @state() private shown: Conversation | null | undefined = undefined
  @state() private chosen: string | null = null
  @state() private reader: UserSession | null = null
  @state() private all = false
  // False until the script runs: a button that does nothing takes no focus.
  @state() private ready = false

  private link: ConversationLink | null = null
  private stop: (() => void) | null = null

  override connectedCallback() {
    super.connectedCallback()
    if (this.hasUpdated) this.bind()
  }

  protected override firstUpdated() {
    this.ready = true
    this.bind()
  }

  override disconnectedCallback() {
    this.stop?.()
    this.stop = null
    super.disconnectedCallback()
  }

  private bind() {
    const link = this.link = conversationLink(this)
    if (!link || this.stop) return
    const stop = effect(() => {
      this.shown = link.shown.value
      this.chosen = link.chosen.value
      this.reader = activeUser.value
    })
    window.addEventListener('keydown', this.onKey)
    this.stop = () => {
      stop()
      window.removeEventListener('keydown', this.onKey)
    }
  }

  // Escape ends the choice, unless something else on the page takes it.
  private onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || !this.link?.chosen.peek()) return
    const path = e.composedPath()
    if (isTypingTarget(path[0]) || path.some((n) => n instanceof HTMLDialogElement) || popoverShows()) return
    this.link.chosen.value = null
  }

  private choose(id: string) {
    if (this.link) this.link.chosen.value = this.chosen === id ? null : id
  }

  protected override updated(changed: PropertyValues) {
    this.toggleAttribute('live', this.shown !== undefined)
    // The button that showed the others is gone: focus goes to the first of them.
    if ((changed as Map<string, unknown>).get('all') === false && this.all) {
      this.renderRoot.querySelectorAll<HTMLElement>('li button')[FIRST_PEOPLE]?.focus()
    }
  }

  // An id is one network's, and on Mastodon one server's: the same rule as
  // the card's own posts. No known server means the page did not say.
  private isReader(p: Person): boolean {
    const { reader } = this
    if (!reader?.account || reader.account.id !== p.id || networkOf(reader) !== p.network) return false
    if (p.network === 'bluesky') return true
    const from = findShell(this)?.getAttribute('instance') || this.instance
    return !from || reader.server?.toLowerCase() === from.toLowerCase()
  }

  private renderPerson(p: Person, posts: number, twice: boolean) {
    const name = this.isReader(p) ? 'You' : p.name
    const count = `${p.started ? 'Started it, ' : ''}${postCount(p.posts.length)}`
    return html`<li><button type="button" ?disabled=${!this.ready} aria-pressed=${this.chosen === p.id ? 'true' : 'false'} @click=${() => this.choose(p.id)}>
      <span class="face"><img class=${`${p.shape}${p.blurred ? ' blurred' : ''}`.trim() || nothing} src=${p.avatar} alt="" width="28" height="28" loading="lazy" decoding="async" /></span>
      <span class="text"><span class="name">${name}<span class="vh"> @${p.acct}, </span></span>${twice ? html`<span class="count" aria-hidden="true">@${p.acct}</span>` : nothing}<span class="count">${count}</span>${posts <= MAX_MARKS
        ? html`<span class="marks" aria-hidden="true">${Array.from({ length: posts }, (_, i) => html`<i class=${p.posts.includes(i) ? 'theirs' : nothing}></i>`)}</span>`
        : nothing}</span>
    </button></li>`
  }

  override render() {
    const now = this.shown !== undefined ? this.shown
      : this.thread && !this.thread.contextFailed ? conversationOf(this.thread, this.instance) : null
    // One person is no conversation to look through.
    if (!now || now.people.length < 2) return nothing
    const { people, posts } = now
    const chosen = people.find((p) => p.id === this.chosen)
    const some = this.all ? people : people.slice(0, FIRST_PEOPLE)
    return html`<aside aria-labelledby="title">
      <h2 id="title">In this conversation</h2>
      <p>${people.length} people, ${postCount(posts)}.<span class="needs-script"> Choose a person to find their posts. Choose again, or press Escape, to end.</span></p>
      <ul>${some.map((p) => this.renderPerson(p, posts, people.some((o) => o !== p && o.name === p.name)))}</ul>
      ${some.length < people.length ? html`<button type="button" class="all needs-script" @click=${() => { this.all = true }}>Show all ${people.length} people</button>` : nothing}
      ${now.missing ? html`<p class="missing">${now.missing}</p>` : nothing}
      <div class="vh" role="status">${chosen
        ? `Showing ${postCount(chosen.posts.length)} by ${this.isReader(chosen) ? 'you' : chosen.name}. The other posts are dimmed.`
        : this.link && this.wasChosen ? 'Showing every post again.' : ''}</div>
    </aside>`
  }

  // Something was chosen before: the end is announced, the start of the page is not.
  private wasChosen = false
  protected override willUpdate() {
    if (this.chosen) this.wasChosen = true
  }
}
