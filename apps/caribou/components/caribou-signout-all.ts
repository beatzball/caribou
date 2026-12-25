import { LitElement, html, css, nothing } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { repeat } from 'lit/directives/repeat.js'
import { effect } from '@preact/signals-core'
import { activeUserKey, isBlueskySession, users, type UserSession } from '@beatzball/caribou-state'
import {
  authorizedApps, signedOutAllNotice, signedOutAllText, signOutEverywhere, signOutHere, type SignedOutAll, type SignoutAllResult,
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

type Row = 'busy' | Exclude<SignoutAllResult, 'done'>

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
    if (this.asking || this.rows.get(user.userKey) === 'busy') return
    this.asking = true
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
    await this.run(user)
  }

  private async run(user: UserSession) {
    const { userKey } = user
    const name = fullHandle(user)
    const done = { name, server: user.server ?? '' }
    this.done = null
    this.setRow(userKey, 'busy')
    this.said = `Ending the sign-in of ${name}…`
    const result = await signOutEverywhere(userKey, done)
    this.setRow(userKey, result === 'done' ? null : result)
    this.said = ''
    this.done = result === 'done' ? done : null
    if (!this.isConnected) {
      // The reader went to another page of the app meanwhile.
      if (result !== 'done') {
        window.dispatchEvent(new CustomEvent('caribou:toast', {
          detail: { kind: 'error', message: `Could not end the sign-in of ${name}. You are still signed in.` },
        }))
      }
      return
    }
    if (result !== 'done') return
    // The button is gone with its account.
    await this.updateComplete
    this.renderRoot.querySelector<HTMLElement>('[role="status"]')?.focus()
  }

  private renderProblem(user: UserSession, row: Row | undefined) {
    if (row !== 'refused' && row !== 'failed') return nothing
    const server = user.server ?? ''
    return html`<div class="problem">
      <div role="alert">
        ${row === 'failed'
          ? html`<p>${server} did not confirm the sign-out. This account is still signed in here.</p>`
          : html`<p>${server} did not let Caribou end this sign-in, so it still works. You can end it
              yourself: revoke each “Caribou” in ${authorizedApps(server)}.</p>`}
      </div>
      <div class="buttons">
        ${row === 'failed' ? html`<caribou-button class="retry" @click=${() => { void this.run(user) }}>Retry</caribou-button>` : nothing}
        <caribou-button class="here" @click=${() => signOutHere(user.userKey)}>Sign out only here</caribou-button>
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
        return html`<div class="account">
          <caribou-button class="all" ?loading=${row === 'busy'} @click=${() => { void this.ask(u) }}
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
