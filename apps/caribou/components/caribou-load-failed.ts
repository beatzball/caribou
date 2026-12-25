import { LitElement, html, css } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import './caribou-app-shell.js'
import './caribou-button.js'

/**
 * Stands in the outlet for a page whose code did not load (#372). The router
 * has set the new address before the page's code arrives, so the old page must
 * not stay under it. The shell stays: the reader can go to another page.
 * Client only.
 */
@customElement('caribou-load-failed')
export class CaribouLoadFailed extends LitElement {
  static override styles = css`
    :host { display: block; }
    div { padding: var(--space-4); color: var(--fg-1); }
    h1 { margin: 0 0 var(--space-2); font-size: 1.5rem; line-height: 2rem; font-weight: 600; color: var(--fg-0); }
    p { margin: 0 0 var(--space-4); }
  `

  @property({ type: Boolean }) offline = false
  @property() instance = ''

  override render() {
    return html`
      <caribou-app-shell instance=${this.instance}>
        <div role="alert">
          <h1>This page could not load</h1>
          <p>${this.offline ? 'You are offline. Connect, then try again.' : 'Check your connection, then try again.'}</p>
          <caribou-button variant="primary" @click=${() => this.dispatchEvent(new Event('retry'))}>Retry</caribou-button>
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
