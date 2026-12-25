import { LitElement, html, css } from 'lit'
import { customElement, property } from 'lit/decorators.js'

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
    div { padding: var(--space-4); color: var(--fg-1); }
    h1 { margin: 0 0 var(--space-2); font-size: 1.5rem; line-height: 2rem; font-weight: 600; color: var(--fg-0); }
    p { margin: 0 0 var(--space-4); }
    /* As <caribou-button variant="primary">. */
    button {
      min-block-size: 44px; padding: var(--space-2) var(--space-3);
      font: inherit; color: var(--accent-fg); background: var(--accent);
      border: 1px solid transparent; border-radius: var(--radius-md); cursor: pointer;
    }
    button:hover { background: color-mix(in srgb, var(--accent) 85%, var(--fg-0)); }
    button:focus-visible { outline: 2px solid var(--fg-0); outline-offset: 1px; }
  `

  @property({ type: Boolean }) offline = false
  @property() instance = ''

  override render() {
    return html`
      <caribou-app-shell instance=${this.instance}>
        <div role="alert">
          <h1>This page could not load</h1>
          <p>${this.offline ? 'You are offline. Connect, then try again.' : 'Check your connection, then try again.'}</p>
          <button type="button" @click=${() => this.dispatchEvent(new Event('retry'))}>Retry</button>
        </div>
      </caribou-app-shell>
    `
  }
}

/**
 * Shows the message in place of the page in `outlet`; resolves on Retry.
 * Null on a full load: the server's page is there to read, and it is the page
 * of this address.
 */
export function showLoadFailed(outlet: Element, online = navigator.onLine !== false): Promise<void> | null {
  if (!outlet.hasAttribute('data-litro-settled')) return null
  const el = document.createElement('caribou-load-failed') as CaribouLoadFailed
  el.offline = !online
  el.instance = outlet.querySelector(':scope > *')?.shadowRoot?.querySelector('caribou-app-shell')?.getAttribute('instance') ?? ''
  const retry = new Promise<void>((resolve) => el.addEventListener('retry', () => resolve(), { once: true }))
  // As the router does for a page: its content is the only child, the reader
  // starts at its top, and the outlet has focus.
  outlet.replaceChildren(el)
  window.scrollTo(0, 0)
  ;(outlet as HTMLElement).focus({ preventScroll: true })
  return retry
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-load-failed': CaribouLoadFailed }
}
