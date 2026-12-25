import { LitElement, html, css } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'

// Antlers in a snowstorm.
const STORM = html`<svg viewBox="0 0 600 300" fill="none" aria-hidden="true"><path fill="var(--hill)" d="M0 205 80 178 150 200 235 168 330 206 420 176 510 204 600 186V300H0Z"/><path stroke="var(--antler)" stroke-width="6" d="M318 268C309 254 291 242 287 220 283 199 294 185 313 180M286 217C279 211 274 203 274 194M288 198C285 190 286 182 291 175M300 185C300 177 303 171 309 167M307 254C312 242 320 236 330 236M319 267C324 258 332 253 342 254M335 254C338 249 342 247 346 247"/><path fill="var(--bg-0)" d="M0 256C80 240 150 264 240 252S420 242 480 256 560 250 600 254V300H0Z"/><path stroke="var(--snow)" stroke-width="3" d="M60 150l14-4M104 214l18-5M138 112l12-3M176 176l16-4M206 72l14-4M230 226l18-5M252 138l12-3M296 46l16-4M340 112l14-4M368 214l18-5M392 66l12-3M414 150l16-4M452 104l14-4M470 222l18-5M508 160l12-3M540 226l14-4M352 176l12-3M150 246l14-4M432 256l16-4"/></svg>`

/**
 * Stands in the outlet for a page whose code did not load (#372). The router
 * has set the new address before the page's code arrives, so the old page must
 * not stay under it. The shell stays: the reader can go to another page.
 * Client only.
 *
 * This is in the app's first chunk, so it imports no other component: the
 * shell would come along on every page start. A page with a shell has loaded
 * it already. After one without (`/`, `/blog`) its tag stays unknown and shows
 * the message alone. Retry is a plain button for the same reason, and the
 * picture is drawn here.
 */
@customElement('caribou-load-failed')
export class CaribouLoadFailed extends LitElement {
  static override styles = css`
    :host { display: block; }
    section { padding: var(--space-4); color: var(--fg-1); }
    h1 { margin: 0 0 var(--space-2); font-size: 1.5rem; line-height: 2rem; font-weight: 600; color: var(--fg-0); }
    p { margin: 0 0 var(--space-4); }
    /* As <caribou-picture>, whose code may be out of reach now. */
    svg {
      display: block; inline-size: min(100%, 370px); block-size: auto; margin-block-end: var(--space-4);
      border-radius: 50% 50% 0 0 / 82% 82% 0 0; stroke-linecap: round;
      background: #0e1230; --hill: #1f2857; --snow: #6f86c9; --antler: #e0b88c;
    }
    @supports (color: light-dark(#000, #fff)) {
      svg {
        background: light-dark(#cfe0f0, #0e1230); --hill: light-dark(#7f9cc3, #1f2857);
        --snow: light-dark(#f3f8fd, #6f86c9); --antler: light-dark(#7a5236, #e0b88c);
      }
    }
    /* As <caribou-button variant="primary">. */
    button {
      min-block-size: 44px; padding: var(--space-2) var(--space-3);
      font: inherit; color: var(--accent-fg); background: var(--accent);
      border: 1px solid transparent; border-radius: var(--radius-md); cursor: pointer;
    }
    button:hover { background: color-mix(in srgb, var(--accent) 85%, var(--fg-0)); }
    button[aria-disabled="true"] { opacity: 0.5; cursor: progress; }
    button:focus-visible { outline: 2px solid var(--fg-0); outline-offset: 1px; }
  `

  @property({ type: Boolean }) offline = false
  @property() instance = ''
  /** Loads the page when the server answers; false when it does not. */
  @property({ attribute: false }) retry: () => Promise<boolean> = async () => false
  @state() private _asking = false
  @state() private _noAnswer = false

  // The alert speaks each change of its text, so this changes it only once.
  private _online = () => {
    this.offline = false
    window.removeEventListener('online', this._online)
  }

  override connectedCallback(): void {
    super.connectedCallback()
    if (this.offline) window.addEventListener('online', this._online)
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback()
    window.removeEventListener('online', this._online)
  }

  private async _retry(): Promise<void> {
    if (this._asking) return
    this._asking = true
    const answered = await this.retry()
    // The page is loading: keep the button off.
    if (answered) return
    this._noAnswer = true
    this._asking = false
  }

  private _advice(): string {
    if (this._noAnswer) return 'Caribou does not answer. Check your connection, then try again.'
    return this.offline ? 'You are offline. Connect, then try again.' : 'Check your connection, then try again.'
  }

  override render() {
    return html`
      <caribou-app-shell instance=${this.instance}>
        <section>
          ${STORM}
          <div role="alert">
            <h1>This page could not load</h1>
            <p>${this._advice()}</p>
          </div>
          <button type="button" aria-disabled=${this._asking} @click=${this._retry}>Retry</button>
        </section>
      </caribou-app-shell>
    `
  }
}

/**
 * Shows the message in place of the page in `outlet`. False on a full load:
 * the server's page is there to read, and it is the page of this address.
 */
export function showLoadFailed(outlet: Element, retry: () => Promise<boolean>, online = navigator.onLine !== false): boolean {
  if (!outlet.hasAttribute('data-litro-settled')) return false
  const el = document.createElement('caribou-load-failed') as CaribouLoadFailed
  el.offline = !online
  el.instance = outlet.querySelector(':scope > *')?.shadowRoot?.querySelector('caribou-app-shell')?.getAttribute('instance') ?? ''
  el.retry = retry
  // As the router does for a page: its content is the only child, the reader
  // starts at its top, and the outlet has focus.
  outlet.replaceChildren(el)
  window.scrollTo(0, 0)
  ;(outlet as HTMLElement).focus({ preventScroll: true })
  return true
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-load-failed': CaribouLoadFailed }
}
