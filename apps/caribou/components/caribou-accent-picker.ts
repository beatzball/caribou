import { LitElement, html, css, unsafeCSS } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { live } from 'lit/directives/live.js'
import { effect } from '@preact/signals-core'
import { ACCENTS, ACCENT_LABELS, accent, currentAccent, setAccent, type Accent } from './_accent.js'
import { choiceStyles } from './_settings-styles.js'
import './caribou-icon.js'

/** `detail.saved` is false when storage refused the choice. */
export const ACCENT_SAVED_EVENT = 'caribou-accent-saved'

// Each swatch shows its color in the current theme: tokens.css has every
// color as `--accent-<id>`, in the dark and the light block.
const SWATCH_COLORS = unsafeCSS(ACCENTS.map((id) =>
  `label[data-accent="${id}"] { --swatch: var(--accent-${id}); }`).join('\n'))

// The accent color picker in Settings > Appearance: one row of swatches,
// one per color, like Elk's theme color picker. It is a native radio group,
// so the arrow keys move and check, and each radio is named by its visible
// color name. The checked swatch has a check mark and a ring, so the choice
// is not shown by color alone. A choice applies to the whole page at once
// (`setAccent`); the sample under the row shows a button and a link in it.
// The head script applies it on the next page load before the first paint.
// It says whether a choice was saved with `ACCENT_SAVED_EVENT`, so the
// Appearance section shows it in its one status line.
@customElement('caribou-accent-picker')
export class CaribouAccentPicker extends LitElement {
  static override styles = [choiceStyles, SWATCH_COLORS, css`
    :host { margin-top: var(--space-4); }
    /* A gap between swatches, so the dots and names do not run together.
       Up to 12px when there is room. On a 320px phone it shrinks so the six
       still fit one row: each swatch is a 44px target, and 46px leaves room
       for the checked name, which is bold and so a little wider ("Orange").
       A larger text size wraps the row. */
    .swatches {
      display: flex; flex-wrap: wrap; row-gap: var(--space-2);
      column-gap: clamp(0px, (100% - 6 * 46px) / 5, var(--space-3));
    }
    label.swatch {
      position: relative; box-sizing: border-box; flex-direction: column; justify-content: center; gap: var(--space-1);
      min-width: 44px; min-height: 44px; padding: var(--space-1) 0;
    }
    /* The radio covers the whole swatch: a click anywhere on it checks,
       and it keeps its place in the accessibility tree and the tab order. */
    label.swatch input {
      position: absolute; inset: 0; width: 100%; height: 100%; margin: 0;
      opacity: 0; cursor: pointer;
    }
    /* WebKit moves focus with the arrow keys but then does not match
       :focus-visible, so after a key the ring follows plain :focus. */
    label.swatch:has(input:focus-visible),
    :host([data-keys]) label.swatch:has(input:focus) { outline: 2px solid var(--accent); outline-offset: 2px; }
    .dot {
      display: grid; place-items: center; width: 2rem; height: 2rem; border-radius: 50%;
      background: var(--swatch); color: var(--accent-fg); font-size: 1.125rem;
    }
    .dot caribou-icon { visibility: hidden; }
    input:checked + .dot { box-shadow: 0 0 0 2px var(--bg-0), 0 0 0 4px var(--fg-0); }
    input:checked + .dot caribou-icon { visibility: visible; }
    .name { color: var(--fg-1); font-size: 0.75em; line-height: 1.2; }
    input:checked ~ .name { color: var(--fg-0); font-weight: 600; }
    .about { margin: var(--space-1) 0 0; padding: 0 var(--space-2); color: var(--fg-muted); font-size: 0.875em; }
    .sample {
      display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-4);
      margin: var(--space-2) 0 0; padding: var(--space-3);
      border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-1);
    }
    .sample-button {
      padding: var(--space-2) var(--space-3); border-radius: var(--radius-md);
      background: var(--accent); color: var(--accent-fg); font-weight: 600;
    }
    .sample-link { color: var(--accent); text-decoration: underline; overflow-wrap: anywhere; }
  `]

  @state() private value: Accent = 'blue'

  private stop?: () => void

  override connectedCallback() {
    super.connectedCallback()
    if (typeof window === 'undefined') return
    // Read storage again, then follow the shown color: another tab can
    // change it while this page is open (`startAccent`).
    accent.value = currentAccent()
    this.stop = effect(() => { this.value = accent.value })
  }

  override disconnectedCallback() {
    this.stop?.()
    this.stop = undefined
    super.disconnectedCallback()
  }

  private onChange = (e: Event) => {
    const value = (e.target as HTMLInputElement).value as Accent
    const saved = setAccent(value)
    if (saved) {
      this.value = value
    } else {
      // The browser has checked the new radio; `live` puts the stored one back.
      this.value = currentAccent()
      this.requestUpdate()
    }
    this.dispatchEvent(new CustomEvent(ACCENT_SAVED_EVENT, { detail: { saved } }))
  }

  // A key in the group shows the focus ring; a pointer hides it again.
  private onKeydown = () => { this.toggleAttribute('data-keys', true) }
  private onPointerdown = () => { this.removeAttribute('data-keys') }

  override render() {
    return html`
      <fieldset aria-describedby="accent-about" @keydown=${this.onKeydown} @pointerdown=${this.onPointerdown}>
        <legend>Accent color</legend>
        <div class="swatches">
          ${ACCENTS.map((id) => html`
            <label class="swatch" data-accent=${id}>
              <input type="radio" name="accent" value=${id} .checked=${live(this.value === id)} @change=${this.onChange} />
              <span class="dot" aria-hidden="true"><caribou-icon name="check"></caribou-icon></span>
              <span class="name">${ACCENT_LABELS[id]}</span>
            </label>`)}
        </div>
      </fieldset>
      <p class="about" id="accent-about">Colors links, buttons and the focus ring. Applies on this device, for every account.</p>
      <div class="sample" aria-hidden="true">
        <span class="sample-button">Post</span>
        <span class="sample-link">A link looks like this</span>
      </div>
    `
  }
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-accent-picker': CaribouAccentPicker }
}
