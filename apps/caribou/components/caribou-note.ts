// The reader's private note about a post's writer (README, "Your private
// note"). One element for one account of one reader: the writer panel makes a
// new one for each. Client only.
import { LitElement, css, html, nothing } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { effect } from '@preact/signals-core'
import {
  activeClient, activeUser, loadRelationship, localNote, relationshipCache, relationshipFor,
} from '@beatzball/caribou-state'
import { closeBox, doneNote, noteEdit, openBox, saveNote, typeNote, type NoteEdit } from './_note-edits.js'
import { boxReset } from './_shared-styles.js'
import './caribou-button.js'

/** Mastodon's own limit. */
const MAX = 2000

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
    /* Inside: the side bar scrolls, and cuts what is outside. */
    textarea:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    p { margin: var(--space-2) 0 0; color: var(--fg-muted); font-size: 0.875em; }
    /* Its room is always there: a line that comes on leaving the box would move the button being tapped. */
    p[role='status'] { min-height: 1.5em; line-height: 1.5; }
    p.failed { color: var(--danger); }
    caribou-button { margin-top: var(--space-2); }
  `]

  @property({ attribute: 'accountid' }) accountId = ''
  @property() name = ''

  // The saved note, and what the reader typed since (`_note-edits.ts`).
  @state() private saved = ''
  @state() private edit: NoteEdit | null = null
  // The reader this element is for. Not a binding: the Bluesky client answers
  // to every name, and Lit would take it for a directive.
  readonly client = activeClient.peek()!
  private generation = activeUser.peek()?.generation
  private stop: (() => void) | null = null

  // Bluesky has no private notes. Its client does not say that `setNote` is missing.
  private get local(): boolean {
    return this.client.capabilities.network === 'bluesky'
  }

  override connectedCallback() {
    super.connectedCallback()
    openBox(this)
    this.stop = effect(() => {
      void relationshipCache.value
      this.edit = noteEdit(this)
      this.show()
    })
  }

  // A sheet that closes, or another writer: what was typed is still saved.
  override disconnectedCallback() {
    this.stop?.()
    this.stop = null
    closeBox(this)
    super.disconnectedCallback()
  }

  private show() {
    this.saved = this.local ? localNote(this.client.userKey, this.accountId)
      : relationshipFor(this.accountId, this.client.userKey)?.note ?? ''
  }

  // It may be newer elsewhere: another tab, or another app.
  private onFocus = () => {
    doneNote(this)
    if (this.edit) return
    if (this.local) this.show()
    else void loadRelationship(this.accountId, { clientSource: () => this.client })
  }

  private onInput = (e: Event) => {
    const { client, generation, accountId, name } = this
    typeNote({ client, generation, accountId, name }, (e.target as HTMLTextAreaElement).value)
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) {
      e.preventDefault()
      this.save()
    }
  }

  private save = () => saveNote(this)

  private onRetry = () => {
    // The button goes while the save runs.
    this.renderRoot.querySelector('textarea')!.focus()
    this.save()
  }

  override render() {
    const { name } = this
    const phase = this.edit?.phase
    const server = this.client.userKey.split('@')[1]
    return html`<div>
      <label for="note">Your note on ${name}</label>
      <textarea id="note" maxlength=${MAX} aria-describedby="where" .value=${this.edit?.text ?? this.saved}
        @focus=${this.onFocus} @input=${this.onInput} @change=${this.save} @keydown=${this.onKey}></textarea>
      <p id="where">${this.local
        ? `${name} does not see this. Bluesky has no private notes, so it stays in this browser. Signing out here deletes it.`
        : `${name} does not see this. It is saved with your account on ${server}. The people who run ${server} can read it.`}</p>
      <p role="status" class=${phase === 'failed' ? 'failed' : nothing}>${phase === 'saving' ? 'Saving…'
        : phase === 'saved' ? 'Saved.' : phase === 'failed' ? 'Could not save your note. The text is still here.' : ''}</p>
      ${phase === 'failed' ? html`<caribou-button variant="secondary" @click=${this.onRetry}>Try again</caribou-button>` : nothing}
    </div>`
  }
}
