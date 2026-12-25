import { LitElement, html, css, nothing, type PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { effect } from '@preact/signals-core'
import { activeUserKey } from '@beatzball/caribou-state'
import { conversationLink, SIDE_BAR, type ChosenPost } from './_conversation.js'
import { searchPath } from './_search-query.js'
import './caribou-icon.js'
import './caribou-signout-form.js'

@customElement('caribou-right-rail')
export class CaribouRightRail extends LitElement {
  static override styles = css`
    :host { display: block; padding: var(--space-3); }
    .card  { background: var(--bg-1); border: 1px solid var(--border); border-radius: var(--radius-md); padding: var(--space-3); margin-bottom: var(--space-3); }
    .session { color: var(--fg-1); }
    .session strong { color: var(--fg-0); }
    .signout-btn { background: transparent; border: 0; padding: 0; color: var(--accent); cursor: pointer; text-decoration: underline; font: inherit; }
    /* The server shows the signed-in line. The head script knows before the
       first paint (server/lib/network-head.ts), so nothing below moves; the
       app keeps [signed-out] in step after that. */
    .signed-in { display: var(--caribou-session-in, block); }
    .browsing { display: var(--caribou-session-out, none); }
    :host([signed-out]) .signed-in { display: none; }
    :host([signed-out]) .browsing { display: block; }
    form.search { position: relative; display: flex; align-items: center; gap: var(--space-2); margin-bottom: var(--space-3); }
    /* Never under 16px: iOS zooms the page into a smaller focused field (README, Text size). */
    form.search input {
      flex: 1; min-width: 0; font: inherit; font-size: max(1em, 16px); color: var(--fg-0);
      background: var(--bg-1); border: 1px solid var(--input-border); border-radius: var(--radius-md);
      padding: var(--space-2) var(--space-3);
    }
    input::placeholder { color: var(--fg-muted); opacity: 1; }
    form.search input:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    form.search caribou-icon { position: absolute; left: var(--space-3); color: var(--fg-muted); pointer-events: none; }
    form.search input { padding-left: calc(var(--space-3) * 2 + 1em); }
    /* In reach at the end of a long page too, so a choice can be ended. */
    .about { position: sticky; top: var(--space-3); max-height: calc(100vh - 2 * var(--space-3)); overflow-y: auto; }
    .vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  `

  @property({ reflect: true }) instance = ''

  // The post whose writer shows; null while this bar is hidden (a small screen).
  @state() private post: ChosenPost | null = null
  private _unsubscribe?: () => void

  override connectedCallback() {
    super.connectedCallback()
    this._unsubscribe = effect(() => {
      this.toggleAttribute('signed-out', activeUserKey.value === null)
    })
    if (this.hasUpdated) this.follow()
  }

  protected override firstUpdated() {
    this.follow()
  }

  // Under a long list of people the panel can be out of sight. Only this bar
  // scrolls, and only on a choice: not when the same card says something new.
  protected override updated(changed: PropertyValues) {
    if (!changed.has('post')) return
    const before = changed.get('post') as ChosenPost | null | undefined
    if (!this.post || this.post.main || this.post.card === before?.card && !before.main) return
    const about = this.renderRoot.querySelector<HTMLElement>('.about')!
    about.scrollTop = about.querySelector<HTMLElement>('caribou-writer')!.offsetTop
  }

  private stopFollow?: () => void
  private follow() {
    const link = conversationLink(this)
    if (!link) return
    const wide = window.matchMedia(SIDE_BAR)
    const read = () => {
      const post = wide.matches ? link.post.value : null
      if (post) void import('./caribou-writer.js')
      this.post = post
    }
    const stop = effect(() => { void link.post.value; read() })
    wide.addEventListener('change', read)
    this.stopFollow = () => { stop(); wide.removeEventListener('change', read) }
  }

  override disconnectedCallback() {
    this._unsubscribe?.()
    this._unsubscribe = undefined
    this.stopFollow?.()
    super.disconnectedCallback()
  }

  // Enter opens /search in the app; without JavaScript the form goes there
  // by itself.
  private onSearch = (e: Event) => {
    e.preventDefault()
    const form = e.currentTarget as HTMLFormElement
    const q = String(new FormData(form).get('q') ?? '').trim()
    void import('@beatzball/litro-router').then(({ LitroRouter }) => LitroRouter.go(searchPath(q, 'accounts')))
  }

  override render() {
    const inst = this.instance
    return html`
      <form class="search" role="search" aria-label="Search" action="/search" method="get" @submit=${this.onSearch}>
        <caribou-icon name="search"></caribou-icon>
        <label class="vh" for="rail-search">Search</label>
        <input id="rail-search" type="search" name="q" autocomplete="off" enterkeyhint="search" placeholder="Search" />
      </form>
      <div>${inst
        // One element around it: happy-dom misplaces a binding at the top of
        // a template. Native sign-out button: it works with JavaScript off.
        ? html`<aside aria-label="Supporting information"><div class="card">
            <div class="session signed-in">Signed in to <strong>${inst}</strong> ·
              <caribou-signout-form>
                <form action="/api/signout" method="post" style="display:inline;">
                  <button type="submit" class="signout-btn">Sign out</button>
                </form>
              </caribou-signout-form>
            </div>
            <div class="session browsing">Browsing <strong>${inst}</strong></div>
          </div></aside>`
        : nothing}</div>
      <div class="about">
        <slot></slot>
        ${this.post ? html`<caribou-writer .author=${this.post.author} instance=${this.post.instance}></caribou-writer>` : nothing}
      </div>
      <div class="vh" role="status">${this.post?.say
        ? `About ${this.post.author.account.displayName || this.post.author.account.username}: in the side bar.` : ''}</div>
    `
  }
}
