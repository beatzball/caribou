import { LitElement, html, css, nothing } from 'lit'
import { customElement, property, query, state } from 'lit/decorators.js'
import { effect } from '@preact/signals-core'
import { resourceNetwork, statusRef, type Account, type CaribouClient, type ReportReason, type Status } from '@beatzball/caribou-mastodon-client'
import { activeClient, activeUser, activeUserKey } from '@beatzball/caribou-state'
import { boxReset } from './_shared-styles.js'
import './caribou-button.js'

// "Report" for a post or an account (#374). The reader sees where the
// report goes, and that it carries their name, before they send it. Nothing
// is sent until Send report. A native `<dialog>`: focus stays inside,
// Escape closes it.

const REASONS: Record<ReportReason, string> = {
  spam: 'Spam',
  misleading: 'It is misleading or pretends to be someone else',
  sexual: 'Unwanted sexual content',
  rude: 'Rude, or harasses someone',
  rules: 'It breaks the rules',
  other: 'Something else',
}
// Mastodon has no kinds of its own for the ones left out.
const MASTODON_REASONS: ReportReason[] = ['spam', 'rules', 'other']
const BLUESKY_REASONS: ReportReason[] = ['spam', 'misleading', 'sexual', 'rude', 'rules', 'other']

// A 4xx is a clear "no": the server kept nothing. With no answer, a request
// timeout or a 5xx, the server may have the report already. There is no way
// to ask, so the reader decides about a second one.
function failureText(err: unknown): { text: string; next: string } {
  const status = (err as { status?: unknown } | null)?.status
  if (typeof status !== 'number' || status < 400 || status >= 500 || status === 408) {
    return {
      text: 'No clear answer came back. The report may have arrived.',
      next: ' If you send it again, the moderators may get it twice.',
    }
  }
  if (status === 403) {
    return {
      text: 'Caribou has no permission to send reports with this sign-in. The report was not sent.',
      next: ' To fix this, sign in again.',
    }
  }
  return { text: 'The report was not sent.', next: ' Try again.' }
}

export interface ReportSubject {
  account: Account
  /** The post, or absent to report the account. */
  status?: Status
}

@customElement('caribou-report-dialog')
export class CaribouReportDialog extends LitElement {
  static override styles = [boxReset, css`
    dialog {
      inline-size: min(28rem, calc(100vw - 2 * var(--space-4)));
      max-block-size: calc(100dvh - 2 * var(--space-4)); overflow: auto;
      padding: var(--space-4); color: var(--fg-0); background: var(--bg-0);
      border: 1px solid var(--border); border-radius: var(--radius-md);
      box-shadow: 0 4px 16px rgb(0 0 0 / 0.25);
    }
    dialog::backdrop { background: rgb(0 0 0 / 0.5); }
    h2 { margin: 0 0 var(--space-2); font-size: 1.125rem; overflow-wrap: anywhere; }
    p { margin: 0 0 var(--space-3); color: var(--fg-1); overflow-wrap: anywhere; }
    strong { color: var(--fg-0); }
    fieldset { margin: 0 0 var(--space-3); padding: 0; border: 0; }
    legend { padding: 0; font-weight: 600; }
    .choice { display: flex; gap: var(--space-2); align-items: center; min-block-size: 44px; overflow-wrap: anywhere; }
    .choice input { flex: none; inline-size: 1.125rem; block-size: 1.125rem; margin: 0; accent-color: var(--accent); }
    .comment { display: block; }
    textarea {
      display: block; inline-size: 100%; margin-top: var(--space-1); padding: var(--space-2); resize: vertical;
      font: inherit; font-size: max(1em, 16px); color: var(--fg-0); background: var(--bg-1);
      border: 1px solid var(--input-border); border-radius: var(--radius-sm);
    }
    textarea:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    [role="alert"] { color: var(--danger); margin: var(--space-2) 0 0; }
    .buttons { display: flex; justify-content: flex-end; gap: var(--space-2); margin-top: var(--space-4); }
  `]

  @property({ attribute: false }) subject: ReportSubject | null = null
  @property({ attribute: false }) client: CaribouClient | null = null
  /** The reader's own server, for a Mastodon report. */
  @property() server = ''

  @state() private sending = false
  @state() private failure = ''
  @query('dialog') private dialog!: HTMLDialogElement
  @query('textarea') private comment!: HTMLTextAreaElement

  private resolve: (() => void) | null = null
  private cancelled = false

  private get bluesky(): boolean { return !!this.subject && resourceNetwork(this.subject.account) === 'bluesky' }
  private get destination(): string {
    return this.bluesky ? 'Bluesky’s moderation service' : `the moderators of ${this.server}`
  }
  /** The server of an account that is not on the reader's, or ''. */
  private get remote(): string {
    const acct = this.subject?.account.acct ?? ''
    return !this.bluesky && acct.includes('@') ? acct.slice(acct.lastIndexOf('@') + 1) : ''
  }

  /** Opens the dialog. Resolves when it closes. */
  async show(): Promise<void> {
    await this.updateComplete
    if (this.cancelled) return
    return new Promise((resolve) => {
      this.resolve = resolve
      this.dialog.showModal()
    })
  }

  /** Closes the dialog, even before it opened. A report on its way still goes. */
  cancel = () => {
    this.cancelled = true
    const resolve = this.resolve
    this.resolve = null
    this.dialog?.close()
    resolve?.()
  }

  private onSubmit = async (e: Event) => {
    e.preventDefault()
    const { subject, client } = this
    if (!subject || !client || this.sending || this.cancelled) return
    const reason = this.renderRoot.querySelector<HTMLInputElement>('input[name="reason"]:checked')?.value as ReportReason | undefined
    if (!reason) {
      this.failure = 'Choose what is wrong first.'
      this.renderRoot.querySelector<HTMLInputElement>('input[name="reason"]')?.focus()
      return
    }
    this.sending = true
    this.failure = ''
    // The choices lock now, and a locked control loses focus.
    this.renderRoot.querySelector<HTMLElement>('caribou-button.send')?.focus()
    try {
      await client.report({
        accountId: subject.account.id,
        ...(subject.status ? { status: statusRef(subject.status) } : {}),
        reason,
        comment: this.comment.value.trim(),
        forward: this.renderRoot.querySelector<HTMLInputElement>('input[name="forward"]')?.checked === true,
      })
    } catch (err) {
      const { text, next } = failureText(err)
      this.sending = false
      this.failure = text + next
      if (this.cancelled) {
        toast('error', text)
        return
      }
      // To the message, not back to Send: a second Enter must not send a
      // second report. A reader who moved to Cancel stays there.
      await this.updateComplete
      if (!this.renderRoot.querySelector('caribou-button.cancel:focus-within')) {
        this.renderRoot.querySelector<HTMLElement>('[role="alert"]')?.focus()
      }
      return
    }
    toast('info', `Report sent to ${this.destination}.`)
    this.cancel()
  }

  override render() {
    const s = this.subject
    if (!s) return nothing
    const reasons = this.bluesky ? BLUESKY_REASONS : MASTODON_REASONS
    return html`<dialog aria-labelledby="h" aria-describedby="to" @close=${this.cancel}>
      <form novalidate @submit=${this.onSubmit}>
        <h2 id="h">${s.status ? `Report a post by @${s.account.acct}` : `Report @${s.account.acct}`}</h2>
        <p id="to">This report goes to <strong>${this.destination}</strong>${this.bluesky ? '' : ', your server'}. They can see that you sent it.</p>
        <fieldset ?disabled=${this.sending}>
          <legend>What is wrong?</legend>
          ${reasons.map((r) => html`<label class="choice"><input type="radio" name="reason" value=${r}>${REASONS[r]}</label>`)}
        </fieldset>
        <label class="comment">Anything to add? (optional)<textarea name="comment" rows="3" maxlength="1000" ?disabled=${this.sending}></textarea></label>
        ${this.remote
          ? html`<label class="choice"><input type="checkbox" name="forward" ?disabled=${this.sending}>
              <span>Also send a copy, without your name, to the moderators of ${this.remote}</span></label>`
          : nothing}
        ${this.failure ? html`<p role="alert" tabindex="-1">${this.failure}</p>` : nothing}
        <div class="buttons">
          <caribou-button class="cancel" variant="secondary" @click=${this.cancel}>Cancel</caribou-button>
          <caribou-button class="send" variant="danger" ?loading=${this.sending} @click=${this.onSubmit}>Send report</caribou-button>
        </div>
      </form>
    </dialog>`
  }
}

function toast(kind: 'info' | 'error', message: string) {
  window.dispatchEvent(new CustomEvent('caribou:toast', { detail: { kind, message } }))
}

/**
 * Opens "Report" as the active account, which must be on the subject's
 * network (and, on Mastodon, on the server its ids are from). Resolves when
 * it closes; it closes when the active account changes. Client only.
 */
export async function openReport(subject: ReportSubject): Promise<void> {
  const client = activeClient.peek()
  if (!client) return
  const el = document.createElement('caribou-report-dialog') as CaribouReportDialog
  el.subject = subject
  el.client = client
  el.server = activeUser.peek()?.server ?? ''
  document.body.appendChild(el)
  const owner = activeUserKey.peek()
  const stop = effect(() => { if (activeUserKey.value !== owner) el.cancel() })
  try {
    await el.show()
  } finally {
    stop()
    el.remove()
  }
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-report-dialog': CaribouReportDialog }
}
