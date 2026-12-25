import { LitElement, html, css } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import './caribou-nav-rail.js'
import './caribou-right-rail.js'
import './caribou-toaster.js'
import './caribou-session-expired.js'
import './caribou-gone-labelers.js'
// Not caribou-compose-dialog: `_composer.ts` loads it on first use.

@customElement('caribou-app-shell')
export class CaribouAppShell extends LitElement {
  static override styles = css`
    :host { display: block; min-height: 100vh; background: var(--bg-0); color: var(--fg-0); }
    .shell-grid {
      display: grid;
      /* minmax(0, …): a track's least width is otherwise its content's
         min-content width, so one wide item (a link card's byline, which
         does not wrap) makes the page wider than a phone. */
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: "main";
      min-height: 100vh;
      /* viewport-fit=cover lets the page run under the notch in landscape. */
      padding-left: env(safe-area-inset-left, 0px);
      padding-right: env(safe-area-inset-right, 0px);
    }
    caribou-nav-rail   { grid-area: nav;   }
    caribou-right-rail { grid-area: right; display: none; }
    main { grid-area: main; max-width: 640px; margin: 0 auto; width: 100%; padding: var(--space-4) 0 calc(var(--space-6) * 2); }
    /* Room for the fixed bottom nav bar: 44px items, 8px padding each side,
       the home indicator inset, and the usual end space. */
    @media (max-width: 767px) {
      main { padding-bottom: calc(60px + var(--space-6) + env(safe-area-inset-bottom, 0px)); }
    }
    @media (min-width: 768px) {
      .shell-grid { grid-template-columns: 56px minmax(0, 1fr); grid-template-areas: "nav main"; }
    }
    /* The rail's longest row, Notifications, is the padding (48px), the
       icon (1.25rem), the gap (8px) and its label (up to 6.5em in the usual
       system fonts). So the column is 200px up to the default text size
       and grows with the larger ones: 250px at Largest (25px). */
    @media (min-width: 1024px) {
      .shell-grid { grid-template-columns: max(200px, 56px + 7.75rem) minmax(0, 1fr) 280px; grid-template-areas: "nav main right"; }
      caribou-right-rail { display: block; }
    }
  `

  @property({ reflect: true }) instance = ''

  override render() {
    return html`
      <caribou-session-expired></caribou-session-expired>
      <caribou-gone-labelers></caribou-gone-labelers>
      <div class="shell-grid">
        <caribou-nav-rail></caribou-nav-rail>
        <main id="caribou-main" tabindex="-1"><slot></slot></main>
        <caribou-right-rail instance=${this.instance}><slot name="aside"></slot></caribou-right-rail>
      </div>
      <caribou-toaster></caribou-toaster>
      <caribou-compose-dialog></caribou-compose-dialog>
    `
  }
}
