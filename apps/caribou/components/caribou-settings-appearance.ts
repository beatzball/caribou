import { LitElement, html, css, unsafeCSS } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { live } from 'lit/directives/live.js'
import { effect } from '@preact/signals-core'
import type { ThemePref } from '@beatzball/caribou-state'
import { currentThemePref, setThemePref } from './_theme.js'
import { TEXT_SIZES, TEXT_SIZE_PERCENT, currentTextSize, setTextSize, textSize, type TextSize } from './_text-size.js'
import { choiceStyles } from './_settings-styles.js'
import './caribou-accent-picker.js'

const OPTIONS: Array<{ value: ThemePref; label: string; hint?: string }> = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'System', hint: '(follows your device)' },
]

// Smaller to larger, as in `TEXT_SIZES`.
const TEXT_SIZE_OPTIONS: Array<{ value: TextSize; label: string }> = [
  { value: 'xs', label: 'Smallest' },
  { value: 'sm', label: 'Smaller' },
  { value: 'md', label: 'Default' },
  { value: 'lg', label: 'Larger' },
  { value: 'xl', label: 'Largest' },
]

const NOT_SAVED = 'Not saved. This browser did not let Caribou store the setting.'

// The text size picker: one row of five steps, smallest on the left, each
// an "Aa" at the size the step gives the page. The steps are native radios,
// so the arrow keys move the choice and the checked step is announced by
// its name ("Larger"). Each radio is see-through and covers its whole step,
// so a tap anywhere on it checks it. The row is in the browser's own text
// size (`medium`), not the page's: it looks the same at every step, and it
// fits a 320px phone even at the largest.
const textSizeStyles = css`
  .steps { display: flex; gap: var(--space-1); max-width: 420px; }
  .step {
    position: relative; display: block; flex: 1 1 0; min-width: 0;
    min-height: 0; padding: 0; border-radius: var(--radius-md);
  }
  .step:hover { background: none; }
  .step input {
    position: absolute; inset: 0; width: 100%; height: 100%;
    margin: 0; opacity: 0; cursor: pointer;
  }
  .face {
    display: block; min-height: 44px; padding: var(--space-2) var(--space-1);
    overflow: hidden; white-space: nowrap; text-align: center;
    font-size: medium; line-height: 1.25; color: var(--fg-0);
    border: 1px solid var(--input-border); border-radius: var(--radius-md); background: var(--bg-0);
  }
  /* An empty character at the largest step's size: every step's line is as
     tall as the largest one, so the five "Aa" stand on one baseline. */
  .face::before { content: '\\200b'; font-size: ${unsafeCSS(TEXT_SIZE_PERCENT.xl)}%; }
  .step:hover .face { background: var(--bg-1); }
  .step input:checked + .face { color: var(--accent-fg); background: var(--accent); border-color: var(--accent); }
  .step input:focus-visible + .face { outline: 2px solid var(--accent); outline-offset: 2px; }
  ${unsafeCSS(TEXT_SIZES.map((id) => `.aa[data-step="${id}"] { font-size: ${TEXT_SIZE_PERCENT[id]}%; }`).join('\n'))}
  /* Windows high contrast drops the background: mark the checked step with
     a thick border in the system's highlight color. */
  @media (forced-colors: active) {
    .step input:checked + .face { border: 3px solid Highlight; }
  }
  .sr-only {
    position: absolute; width: 1px; height: 1px; overflow: hidden;
    clip: rect(0 0 0 0); clip-path: inset(50%); white-space: nowrap;
  }
  .step-name { margin: var(--space-1) 0 0; padding: 0 var(--space-2); color: var(--fg-muted); font-size: 0.875em; }
`

// The theme, for the active account, and the text size, for this device.
// A choice applies at once (`setThemePref`, `setTextSize`), and the head
// scripts apply it on the next page load before the first paint. The whole
// page is the text size's preview; the sample post under its radios shows
// post text even here. The sample, and the checked step's name under the
// row, are hidden from assistive technology: the checked radio already says
// which step it is.
@customElement('caribou-settings-appearance')
export class CaribouSettingsAppearance extends LitElement {
  static override styles = [choiceStyles, textSizeStyles, css`
    fieldset + fieldset { margin-top: var(--space-4); }
    /* Outside the fieldset, so a screen reader reads it once: as the
       group's description, not again as its content. */
    .about { margin: var(--space-1) 0 0; padding: 0 var(--space-2); color: var(--fg-muted); font-size: 0.875em; }
    .sample {
      display: flex; gap: var(--space-3); margin: var(--space-2) 0 0; padding: var(--space-3);
      border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-1);
    }
    .sample-avatar { width: 48px; height: 48px; flex: none; border-radius: var(--radius-md); background: var(--bg-2); }
    .sample-body { min-width: 0; }
    .sample-header { display: flex; flex-wrap: wrap; gap: 0 var(--space-2); align-items: baseline; }
    .sample-name { color: var(--fg-0); font-weight: 700; }
    .sample-acct { color: var(--fg-muted); overflow-wrap: anywhere; }
    .sample-text { margin: var(--space-2) 0 0; color: var(--fg-0); overflow-wrap: anywhere; }
  `]

  @state() private theme: ThemePref = 'dark'
  @state() private size: TextSize = 'md'
  @state() private status = ''

  private stopSize?: () => void

  override connectedCallback() {
    super.connectedCallback()
    if (typeof window === 'undefined') return
    this.theme = currentThemePref()
    // Read storage again, then follow the shown size: another tab can change
    // it while this page is open (`startTextSize`).
    textSize.value = currentTextSize()
    this.stopSize = effect(() => { this.size = textSize.value })
  }

  override disconnectedCallback() {
    this.stopSize?.()
    this.stopSize = undefined
    super.disconnectedCallback()
  }

  private onChange = (e: Event) => {
    const value = (e.target as HTMLInputElement).value as ThemePref
    if (setThemePref(value)) {
      this.theme = value
      this.status = ''
    } else {
      // The browser has checked the new radio; `live` puts the stored one back.
      this.theme = currentThemePref()
      this.status = NOT_SAVED
      this.requestUpdate()
    }
  }

  private onSizeChange = (e: Event) => {
    const value = (e.target as HTMLInputElement).value as TextSize
    if (setTextSize(value)) {
      this.size = value
      this.status = ''
    } else {
      this.size = currentTextSize()
      this.status = NOT_SAVED
      this.requestUpdate()
    }
  }

  // The accent picker saves on its own and says whether it could
  // (`ACCENT_SAVED_EVENT`).
  private onAccentSaved = (e: CustomEvent<{ saved: boolean }>) => {
    this.status = e.detail.saved ? '' : NOT_SAVED
  }

  override render() {
    return html`
      <fieldset>
        <legend>Theme</legend>
        ${OPTIONS.map((o) => html`
          <label>
            <input type="radio" name="theme" value=${o.value} .checked=${live(this.theme === o.value)} @change=${this.onChange} />
            ${o.label}${o.hint ? html` <span class="hint">${o.hint}</span>` : ''}
          </label>`)}
      </fieldset>
      <fieldset aria-describedby="text-size-about">
        <legend>Text size</legend>
        <div class="steps">
          ${TEXT_SIZE_OPTIONS.map((o) => html`
            <label class="step">
              <input type="radio" name="text-size" value=${o.value} .checked=${live(this.size === o.value)} @change=${this.onSizeChange} />
              <span class="face" aria-hidden="true"><span class="aa" data-step=${o.value}>Aa</span></span>
              <span class="sr-only">${o.label}</span>
            </label>`)}
        </div>
        <p class="step-name" aria-hidden="true">${TEXT_SIZE_OPTIONS.find((o) => o.value === this.size)!.label}</p>
      </fieldset>
      <p class="about" id="text-size-about">Applies on this device, for every account.</p>
      <div class="sample" aria-hidden="true">
        <div class="sample-avatar"></div>
        <div class="sample-body">
          <div class="sample-header">
            <span class="sample-name">Alice Example</span>
            <span class="sample-acct">@alice@example.social</span>
          </div>
          <p class="sample-text">This is how posts look at this size. Names, menus and the compose box change with it.</p>
        </div>
      </div>
      <caribou-accent-picker @caribou-accent-saved=${this.onAccentSaved}></caribou-accent-picker>
      <p class="status" role="status">${this.status}</p>
    `
  }
}
