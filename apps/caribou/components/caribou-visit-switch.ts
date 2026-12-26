import { LitElement, html } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { live } from 'lit/directives/live.js'
import { effect } from '@preact/signals-core'
import { choiceStyles } from './_settings-styles.js'
import { browserSaysNo, countsVisits, setVisitChoice, syncVisitChoice, visitChoice } from './_visit-count.js'

// "Count my visits", for this device: in Settings and on the privacy page.
// The server and the first client render show it as on, but not usable: what
// the browser knows comes after that, and without JavaScript it does nothing.
@customElement('caribou-visit-switch')
export class CaribouVisitSwitch extends LitElement {
  static override styles = choiceStyles

  @state() private on = true
  @state() private hint = ''
  @state() private blocked = true
  @state() private status = ''
  private dispose?: () => void

  protected override firstUpdated() { this.follow() }

  override connectedCallback() {
    super.connectedCallback()
    if (this.hasUpdated) this.follow()
  }

  override disconnectedCallback() {
    this.dispose?.()
    this.dispose = undefined
    super.disconnectedCallback()
  }

  private follow() {
    const counts = countsVisits()
    this.blocked = !counts || browserSaysNo()
    this.hint = !counts ? 'This site does not count visits.'
      : this.blocked ? 'Your browser asks sites not to track you, so your visits are not counted.' : ''
    syncVisitChoice()
    this.dispose = effect(() => { this.on = counts && !browserSaysNo() && visitChoice.value !== 'off' })
  }

  private onChange = (e: Event) => {
    const saved = setVisitChoice((e.target as HTMLInputElement).checked ? 'ok' : 'off')
    this.status = saved ? '' : 'Not saved. This browser did not let Caribou store the setting.'
    this.requestUpdate()
  }

  override render() {
    return html`
      <label>
        <input type="checkbox" .checked=${live(this.on)} ?checked=${this.on} ?disabled=${this.blocked} aria-describedby="hint" @change=${this.onChange} />
        Count my visits on this device
      </label>
      <p class="hint" id="hint">${this.hint}</p>
      <p class="status" role="status">${this.status}</p>
    `
  }
}
