import { LitElement, html, css } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { live } from 'lit/directives/live.js'
import {
  activeUserKey, defaultTimelineOf, homeEndsOf, readPrefs, updatePrefs, type DefaultTimeline,
} from '@beatzball/caribou-state'
import { choiceStyles } from './_settings-styles.js'

const OPTIONS: Array<{ value: DefaultTimeline; label: string }> = [
  { value: 'home', label: 'Home' },
  { value: 'local', label: 'Local' },
  { value: 'public', label: 'Public' },
]

// The timeline the app opens for the active account: after sign-in, and on
// `/` (the inline script in `server/lib/root-forward-head.ts` and
// `components/_root-forward.ts`), and whether Home ends (`_home-visit.ts`,
// read when Home opens).
@customElement('caribou-settings-timeline')
export class CaribouSettingsTimeline extends LitElement {
  static override styles = [choiceStyles, css`
    fieldset { margin-block-end: var(--space-3); }
  `]

  @state() private value: DefaultTimeline = 'home'
  @state() private homeEnds = true
  @state() private status = ''

  override connectedCallback() {
    super.connectedCallback()
    const key = typeof window !== 'undefined' ? activeUserKey.peek() : null
    if (!key) return
    this.value = defaultTimelineOf(readPrefs(key))
    this.homeEnds = homeEndsOf(readPrefs(key))
  }

  private onChange = (e: Event) => {
    const value = (e.target as HTMLInputElement).value as DefaultTimeline
    const key = activeUserKey.peek()
    if (key && updatePrefs(key, { defaultTimeline: value })) {
      this.value = value
      this.status = ''
    } else {
      // The browser has checked the new radio; `live` puts the stored one back.
      this.value = key ? defaultTimelineOf(readPrefs(key)) : 'home'
      this.status = 'Not saved. This browser did not let Caribou store the setting.'
      this.requestUpdate()
    }
  }

  private onHomeEnds = (e: Event) => {
    const on = (e.target as HTMLInputElement).checked
    const key = activeUserKey.peek()
    const saved = !!key && updatePrefs(key, { homeEnds: on })
    this.homeEnds = saved ? on : key ? homeEndsOf(readPrefs(key)) : true
    this.status = saved ? '' : 'Not saved. This browser did not let Caribou store the setting.'
    // `live` puts a refused box back.
    this.requestUpdate()
  }

  override render() {
    return html`
      <fieldset>
        <legend>Open after sign-in</legend>
        ${OPTIONS.map((o) => html`
          <label>
            <input type="radio" name="default-timeline" value=${o.value} .checked=${live(this.value === o.value)} @change=${this.onChange} />
            ${o.label}
          </label>`)}
      </fieldset>
      <label>
        <input type="checkbox" name="home-ends" .checked=${live(this.homeEnds)} @change=${this.onHomeEnds} />
        Home stops where I last caught up
      </label>
      <p class="status" role="status">${this.status}</p>
    `
  }
}
