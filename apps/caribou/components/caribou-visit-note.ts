import { LitElement, html, css, nothing } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { effect } from '@preact/signals-core'
import { browserSaysNo, setVisitChoice, visitChoice, visitPath } from './_visit-count.js'
import { spaClick } from './_spa-link.js'

/**
 * The note that Caribou counts visits. It shows until the reader answers it,
 * and it stops nothing: the page under it works. One element for the whole
 * document, put in `body` at start-up (`app-main.ts`), only when the
 * operator counts visits. Client-only, so no page hydrates it.
 */
@customElement('caribou-visit-note')
export class CaribouVisitNote extends LitElement {
  static override styles = css`
    section {
      position: fixed; z-index: 3; box-sizing: border-box;
      inset-inline: var(--space-3); margin-inline: auto; width: fit-content; max-width: min(640px, 100% - 2 * var(--space-3));
      bottom: calc(var(--space-3) + env(safe-area-inset-bottom, 0px));
      display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--space-3);
      padding: var(--space-2) var(--space-4);
      background: var(--bg-1); color: var(--fg-0);
      border: 1px solid var(--input-border); border-radius: var(--radius-md);
      font-size: 0.875rem; line-height: 1.4;
    }
    /* Above the phone's bottom bar, which only the app's own pages have. */
    @media (max-width: 767px) {
      :host([bar]) section { bottom: calc(61px + var(--space-3) + env(safe-area-inset-bottom, 0px)); }
    }
    p { margin: 0; flex: 1 1 16rem; padding-block: var(--space-1); }
    div { display: flex; flex-wrap: wrap; gap: 0 var(--space-3); }
    button, a {
      display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; padding: 0; justify-content: center;
      background: none; border: 0; font: inherit; color: var(--accent); cursor: pointer; text-decoration-line: underline;
    }
    button:focus-visible, a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: var(--radius-sm); }
  `

  @state() private open = false
  // "Turn off" worked, but only until the page loads again.
  @state() private notSaved = false
  private dispose?: () => void

  override connectedCallback() {
    super.connectedCallback()
    this.dispose = effect(() => {
      this.open = visitChoice.value === null && !browserSaysNo()
      this.toggleAttribute('bar', visitPath.value !== '/')
    })
  }

  override disconnectedCallback() {
    this.dispose?.()
    this.dispose = undefined
    super.disconnectedCallback()
  }

  private answer(choice: 'ok' | 'off') {
    if (setVisitChoice(choice)) return
    // Storage refused it. A lost "OK" only shows the note again one day.
    this.open = false
    this.notSaved = choice === 'off'
  }

  override render() {
    if (this.notSaved) {
      return html`
        <section aria-label="Visit counts">
          <p role="alert">Turned off until this page loads again. This browser did not let Caribou store your choice.</p>
          <div><button type="button" @click=${() => { this.notSaved = false }}>Close</button></div>
        </section>
      `
    }
    if (!this.open) return nothing
    return html`
      <section aria-label="Visit counts">
        <p>Caribou counts visits without cookies. It does not save your IP address with them.</p>
        <div>
          <button type="button" @click=${() => this.answer('ok')}>OK</button>
          <button type="button" @click=${() => this.answer('off')}>Turn off</button>
          <a href="/privacy" @click=${spaClick}>Privacy</a>
        </div>
      </section>
    `
  }
}
