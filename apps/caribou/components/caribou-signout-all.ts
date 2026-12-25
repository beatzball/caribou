import { LitElement, html, css, nothing } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { keyed } from 'lit/directives/keyed.js'
import { repeat } from 'lit/directives/repeat.js'
import { effect } from '@preact/signals-core'
import { activeUserKey, isBlueskySession, users, type UserSession } from '@beatzball/caribou-state'
import {
  authorizedApps, hasOtherSignIn, signedOutAllNotice, signedOutAllText, signOutEverywhere, signOutHere, tokensOf, type SignedOutAll, type SignoutAllResult,
} from './_signout-all.js'
import { confirmDialog } from './caribou-confirm-dialog.js'
import { fullHandle, orderAccounts } from './caribou-nav-rail.js'
import './caribou-button.js'

// Bluesky's own account page, where a reader can revoke an app
// (atproto.com/guides/account-management). Accounts on Bluesky's servers have
// theirs at bsky.social; the reference server has it at /account.
export function blueskyAccountPage(pds: string): { url: string; sure: boolean } | null {
  let host: string
  try { host = new URL(pds).host } catch { return null }
  return host === 'bsky.social' || host.endsWith('.host.bsky.network')
    ? { url: 'https://bsky.social/account', sure: true }
    : { url: `https://${host}/account`, sure: false }
}

interface Row {
  busy: boolean
  /** How the last try ended. It stays while a retry runs, so focus does too. */
  problem?: Exclude<SignoutAllResult, 'done'>
  /** What the reader said yes to. */
  tokens: string[]
  tries: number
}

// "Sign out on all devices" on /settings, one button per Mastodon account
// (#365; README, "Sign out on all devices"). Client only.
@customElement('caribou-signout-all')
export class CaribouSignoutAll extends LitElement {
  static override styles = css`
    :host { display: block; color: var(--fg-1); }
    h3 { font-size: 1rem; font-weight: 600; margin: var(--space-4) 0 var(--space-2); color: var(--fg-0); }
    p { margin: 0 0 var(--space-3); overflow-wrap: anywhere; }
    p:empty { margin: 0; }
    a { color: var(--accent); }
    .account { margin-bottom: var(--space-3); }
    caribou-button { max-width: 100%; --caribou-button-size: 44px; }
    caribou-button::part(button) { overflow-wrap: anywhere; }
    .all { --caribou-button-fg: var(--danger); }
    .problem {
      margin-top: var(--space-2); padding: var(--space-3);
      border: 1px solid var(--danger); border-radius: var(--radius-md); color: var(--fg-0);
    }
    .buttons { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  `

  @state() private accounts: UserSession[] = []
  @state() private rows = new Map<string, Row>()
  @state() private said = ''
  @state() private done: SignedOutAll | null = null
  private asking = false
  private stop?: () => void

  override connectedCallback() {
    super.connectedCallback()
    if (typeof window === 'undefined') return
    this.done = signedOutAllNotice()
    this.stop = effect(() => { this.accounts = orderAccounts(users.value.values(), activeUserKey.value) })
  }

  override disconnectedCallback() {
    this.stop?.()
    this.stop = undefined
    super.disconnectedCallback()
  }

  private setRow(key: string, row: Row | null) {
    const rows = new Map(this.rows)
    if (row) rows.set(key, row)
    else rows.delete(key)
    this.rows = rows
  }

  private async ask(user: UserSession) {
    if (this.asking || this.rows.get(user.userKey)?.busy) return
    this.asking = true
    const tokens = tokensOf(user.userKey)
    try {
      const ok = await confirmDialog({
        title: `End this sign-in of ${fullHandle(user)}?`,
        message: 'This signs you out here and in the browsers that share this sign-in. '
          + 'A browser that signed in at another time can have its own sign-in, and that one stays. '
          + `To end every sign-in, use Authorized apps on ${user.server}. `
          + 'Other apps are not touched. The drafts and settings of this account in this browser are deleted.',
        confirmLabel: 'End this sign-in',
      })
      if (!ok) return
    } finally {
      this.asking = false
    }
    await this.run(user, tokens)
  }

  private retry(user: UserSession, tokens: string[]) {
    // The yes was not for a sign-in that came since.
    void (hasOtherSignIn(user.userKey, tokens) ? this.ask(user) : this.run(user, tokens))
  }

  private async run(user: UserSession, tokens: string[]) {
    const { userKey } = user
    const name = fullHandle(user)
    const done = { name, server: user.server ?? '' }
    this.done = null
    const { problem, tries = 0 } = this.rows.get(userKey) ?? {}
    this.setRow(userKey, { busy: true, problem, tokens, tries })
    this.said = `Ending the sign-in of ${name}…`
    const result = await signOutEverywhere(userKey, tokens, done)
    this.setRow(userKey, result === 'done' ? null : { busy: false, problem: result, tokens, tries: tries + 1 })
    this.said = ''
    this.done = result === 'done' ? done : null
    if (!this.isConnected) {
      // The reader went to another page of the app meanwhile.
      if (result !== 'done') {
        window.dispatchEvent(new CustomEvent('caribou:toast', {
          detail: { kind: 'error', message: `The sign-out of ${name} is not confirmed. The account stays in this browser.` },
        }))
      }
      return
    }
    await this.updateComplete
    if (result !== 'done') {
      // Only a failure has Retry. When that button had focus and is gone, the
      // account's own button takes it.
      if (problem === 'failed' && result !== 'failed' && !this.shadowRoot?.activeElement) {
        this.renderRoot.querySelector<HTMLElement>(`[data-account="${CSS.escape(userKey)}"] .all`)?.focus()
      }
      return
    }
    // The button is gone with its account.
    this.renderRoot.querySelector<HTMLElement>('[role="status"]')?.focus()
  }

  private renderProblem(user: UserSession, row: Row | undefined) {
    if (!row?.problem) return nothing
    const name = fullHandle(user)
    const byHand = html`<span>revoke each “Caribou” in ${authorizedApps(user.server ?? '')}</span>`
    return html`<div class="problem">
      ${keyed(row.tries, html`<div role="alert">
        ${row.problem === 'failed'
          ? html`<p>The sign-out of ${name} is not confirmed. The account stays in this browser. You can try again.</p>`
          : row.problem === 'refused'
            ? html`<p>The sign-out of ${name} is not confirmed: Caribou could not end this sign-in. The account stays in this
                browser. You can end it yourself: ${byHand}.</p>`
            : html`<p>${name} signed in again in this browser meanwhile. The new sign-in stays. To end it too, use the button above.</p>`}
      </div>`)}
      <div class="buttons">
        ${row.problem === 'failed' ? html`<caribou-button class="retry" label=${`Retry for ${name}`} ?loading=${row.busy}
          @click=${() => this.retry(user, row.tokens)}>Retry</caribou-button>` : nothing}
        <caribou-button class="here" label=${`Sign out only here: ${name}`} @click=${() => signOutHere(user.userKey)}>Sign out only here</caribou-button>
      </div>
    </div>`
  }

  private renderBluesky() {
    const pages = new Map(this.accounts.flatMap((u) => {
      const page = isBlueskySession(u) ? blueskyAccountPage(u.pds) : null
      return page ? [[page.url, page] as const] : []
    }))
    return [...pages.values()].map(({ url, sure }) => html`<p class="bluesky">Bluesky: each sign-in is separate, and Caribou cannot end the
      others. ${sure ? 'You can revoke Caribou' : 'If your server has an account page, you can revoke Caribou there'} under “Connected apps”:
      <a href=${url} target="_blank" rel="noopener noreferrer">${url.slice('https://'.length)}</a>.</p>`)
  }

  override render() {
    if (this.accounts.length === 0 && !this.done) return nothing
    const mastodon = this.accounts.filter((u) => !isBlueskySession(u))
    return html`<div>
      <h3>Sign out on all devices</h3>
      ${mastodon.length ? html`<p>This ends a sign-in here and in the browsers that share it. A browser that signed in at another
        time can have its own. To end every sign-in, revoke each “Caribou” in
        ${[...new Set(mastodon.map((u) => u.server ?? ''))].map((s, i) => html`<span>${i ? ' and ' : ''}${authorizedApps(s)}</span>`)}.</p>` : nothing}
      ${repeat(mastodon, (u) => u.userKey, (u) => {
        const row = this.rows.get(u.userKey)
        return html`<div class="account" data-account=${u.userKey}>
          <caribou-button class="all" ?loading=${row?.busy ?? false} @click=${() => { void this.ask(u) }}
            >End this sign-in of ${fullHandle(u)}</caribou-button>
          ${this.renderProblem(u, row)}
        </div>`
      })}
      ${this.renderBluesky()}
      <p role="status" tabindex="-1">${this.done ? signedOutAllText(this.done) : this.said}</p>
    </div>`
  }
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-signout-all': CaribouSignoutAll }
}
