// The reader's private note about a post's writer (README, "Your private
// note"). One element for one account of one reader: the writer panel makes a
// new one for each. Client only.
import { LitElement, css, html, nothing } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { effect } from '@preact/signals-core'
import {
  activeClient, createKeepAlive, loadRelationship, localNote, ownerGeneration, relationshipCache, relationshipFor, saveLocalNote, saveServerNote,
} from '@beatzball/caribou-state'
import { boxReset } from './_shared-styles.js'
import './caribou-button.js'

/** Mastodon's own limit. */
const MAX = 2000

// Text that could not be saved, by account id, so it is still there when the
// reader comes back to the writer. In memory only, and emptied when the
// active account changes.
const unsaved = createKeepAlive<string | null>(20)

@customElement('caribou-note')
export class CaribouNote extends LitElement {
  static override styles = [boxReset, css`
    :host { display: block; margin-top: var(--space-3); padding-top: var(--space-3); border-top: 1px solid var(--border); }
    label { display: block; margin-bottom: var(--space-2); font-weight: 600; color: var(--fg-0); overflow-wrap: anywhere; }
    /* Never under 16px: iOS zooms the page into a smaller focused field (README, Text size). */
    textarea {
      display: block; width: 100%; min-height: 5.5em; resize: vertical; padding: var(--space-2) var(--space-3);
      font: inherit; font-size: max(1em, 16px); color: var(--fg-0); background: var(--bg-1);
      border: 1px solid var(--input-border); border-radius: var(--radius-md);
    }
    textarea:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    p { margin: var(--space-2) 0 0; color: var(--fg-muted); font-size: 0.875em; }
    /* Its room is always there: a line that comes on leaving the box would move the button being tapped. */
    p[role='status'] { min-height: 1.5em; line-height: 1.5; }
    p.failed { color: var(--danger); }
    caribou-button { margin-top: var(--space-2); }
  `]

  @property({ attribute: 'accountid' }) accountId = ''
  @property() name = ''

  @state() private text = ''
  @state() private phase: 'idle' | 'saving' | 'saved' | 'failed' = 'idle'
  // The reader this element is for. Not a binding: the Bluesky client answers
  // to every name, and Lit would take it for a directive.
  private client = activeClient.peek()!
  // The reader changed the text since it was last saved or read.
  private dirty = false
  private saves = 0
  private generation = ownerGeneration()
  private stop: (() => void) | null = null

  // Bluesky has no private notes. Its client does not say that `setNote` is missing.
  private get local(): boolean {
    return this.client.capabilities.network === 'bluesky'
  }

  override connectedCallback() {
    super.connectedCallback()
    this.generation = ownerGeneration()
    const kept = unsaved.get(this.accountId) ?? null
    if (kept !== null) {
      this.text = kept
      this.dirty = true
      this.phase = 'failed'
    }
    this.stop = effect(() => {
      void relationshipCache.value
      this.show()
    })
  }

  // A sheet that closes, or another writer: what was typed is still saved.
  override disconnectedCallback() {
    this.stop?.()
    this.stop = null
    void this.save()
    super.disconnectedCallback()
  }

  /** The saved note, unless the reader is changing it. A save that fails puts the old note in the cache first. */
  private show() {
    if (this.dirty || this.phase === 'saving') return
    this.text = this.local ? localNote(this.client.userKey, this.accountId)
      : relationshipFor(this.accountId, this.client.userKey)?.note ?? ''
  }

  // It may be newer elsewhere: another tab, or another app.
  private onFocus = () => {
    if (this.dirty) return
    if (this.local) this.show()
    else void loadRelationship(this.accountId, { clientSource: () => this.client })
  }

  private onInput = (e: Event) => {
    this.text = (e.target as HTMLTextAreaElement).value
    this.dirty = true
    if (this.phase !== 'saving') this.phase = 'idle'
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) {
      e.preventDefault()
      void this.save()
    }
  }

  private save = async () => {
    const { client, accountId, text, generation } = this
    // After an account change the text belongs to nobody here.
    if (!this.dirty || generation !== ownerGeneration()) return
    const mine = ++this.saves
    this.dirty = false
    this.phase = 'saving'
    const ok = this.local ? saveLocalNote(client.userKey, accountId, text) : await saveServerNote(client, accountId, text)
    // A later save, or another account: this answer says nothing any more.
    if (mine !== this.saves || generation !== ownerGeneration()) return
    unsaved.set(accountId, ok ? null : this.text)
    if (!ok) this.dirty = true
    this.phase = ok ? (this.dirty ? 'idle' : 'saved') : 'failed'
  }

  override render() {
    const { phase } = this
    return html`<div>
      <label for="note">Your note on ${this.name}</label>
      <textarea id="note" maxlength=${MAX} aria-describedby="where" .value=${this.text}
        @focus=${this.onFocus} @input=${this.onInput} @change=${this.save} @keydown=${this.onKey}></textarea>
      <p id="where">${this.local
        ? 'Other people do not see this. Bluesky has no private notes, so it stays in this browser. Signing out here deletes it.'
        : `Other people do not see this. It is saved with your account on ${this.client.userKey.split('@')[1]}.`}</p>
      <p role="status" class=${phase === 'failed' ? 'failed' : nothing}>${phase === 'saving' ? 'Saving…'
        : phase === 'saved' ? 'Saved.' : phase === 'failed' ? 'Could not save your note. The text is still here.' : ''}</p>
      ${phase === 'failed' ? html`<caribou-button variant="secondary" @click=${this.save}>Try again</caribou-button>` : nothing}
    </div>`
  }
}
