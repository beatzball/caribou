import { LitElement, html, css } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'

/**
 * Stands in the outlet for a page whose code did not load (#372). The router
 * has set the new address before the page's code arrives, so the old page must
 * not stay under it. The shell stays: the reader can go to another page.
 * Client only.
 *
 * This is in the app's first chunk, so it imports no other component: the
 * shell would come along on every page start. A page with a shell has loaded
 * it already. After one without (`/`, `/blog`) its tag stays unknown and shows
 * the message alone. Retry is a plain button for the same reason.
 */
@customElement('caribou-load-failed')
export class CaribouLoadFailed extends LitElement {
  static override styles = css`
    :host { display: block; }
    section { padding: var(--space-4); color: var(--fg-1); }
    h1 { margin: 0 0 var(--space-2); font-size: 1.5rem; line-height: 2rem; font-weight: 600; color: var(--fg-0); }
    p { margin: 0 0 var(--space-4); }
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
