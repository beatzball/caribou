import { LitElement, html, css, nothing } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { effect } from '@preact/signals-core'
import type { UserKey } from '@beatzball/caribou-auth'
import { deleteKeptData, keptData, users, type KeptData } from '@beatzball/caribou-state'
import { confirmDialog } from './caribou-confirm-dialog.js'
import './caribou-button.js'

// A Bluesky key is `<did>@bsky`: the handle went with the sign-in.
function nameOf(userKey: UserKey): string {
  return userKey.endsWith('@bsky') ? `Bluesky account ${userKey.slice(0, -'@bsky'.length)}` : `@${userKey}`
}

function contents({ drafts, notes }: KeptData): string {
  const parts = [[drafts, 'draft'], [notes, 'private note']] as const
  const counted = parts.filter(([n]) => n > 0).map(([n, what]) => `${n} ${what}${n === 1 ? '' : 's'}`)
  return counted.length === 0 ? 'settings' : `${counted.join(', ')} and settings`
}

// The drafts, private notes and settings of accounts that are not signed in any more (#215):
// a sign-in that ended by itself keeps them. Shown on /settings, signed in or
// not; nothing at all while there are none. Client only.
@customElement('caribou-settings-kept')
export class CaribouSettingsKept extends LitElement {
  static override styles = css`
    :host { display: block; color: var(--fg-1); }
    :host([page]) { padding: 0 1rem; }
    h2 { font-size: 1.125rem; font-weight: 600; margin: var(--space-4) 0 var(--space-2); color: var(--fg-0); }
    p { margin: 0 0 var(--space-3); max-width: 640px; }
    ul { list-style: none; margin: 0; padding: 0; max-width: 640px; }
    li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); margin-bottom: var(--space-2); }
    .who { min-width: 0; overflow-wrap: anywhere; }
    .name { color: var(--fg-0); }
    caribou-button { --caribou-button-size: 44px; }
  `

  @state() private kept: KeptData[] = []
  @state() private said = ''
  private stop?: () => void
  private read = () => { this.kept = keptData() }

  override connectedCallback() {
    super.connectedCallback()
    if (typeof window === 'undefined') return
    window.addEventListener('storage', this.read)
    this.stop = effect(() => { void users.value; this.read() })
  }

  override disconnectedCallback() {
    if (typeof window !== 'undefined') window.removeEventListener('storage', this.read)
    this.stop?.()
    this.stop = undefined
    super.disconnectedCallback()
  }

  private onDelete = async (kept: KeptData) => {
    const { userKey } = kept
    const name = nameOf(userKey)
    const ok = await confirmDialog({
      title: `Delete the data of ${name}?`,
      message: `This deletes ${contents(kept)} from this browser. You cannot undo it.`,
      confirmLabel: 'Delete',
    })
    if (!ok) return
    this.said = deleteKeptData(userKey) ? `Deleted the data of ${name}.` : `Could not delete the data of ${name}.`
    this.read()
    // The button is gone with its row.
    await this.updateComplete
    this.renderRoot.querySelector<HTMLElement>('[role="status"]')?.focus()
  }

  override render() {
    if (this.kept.length === 0 && !this.said) return nothing
    return html`
      <h2>Data of accounts that are signed out</h2>
      ${this.kept.length ? html`
        <p>These sign-ins ended by themselves, so Caribou kept the drafts, private notes and settings in this browser. Sign in again to use them, or delete them here.</p>
        <ul>${this.kept.map((k) => html`<li>
          <span class="who"><span class="name">${nameOf(k.userKey)}</span>: ${contents(k)}</span>
          <caribou-button variant="danger" label=${`Delete the data of ${nameOf(k.userKey)}`}
            @click=${() => { void this.onDelete(k) }}>Delete</caribou-button>
        </li>`)}</ul>` : nothing}
      <p role="status" tabindex="-1">${this.said}</p>
    `
  }
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-settings-kept': CaribouSettingsKept }
}
