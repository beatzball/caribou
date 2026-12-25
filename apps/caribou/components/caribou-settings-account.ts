import { LitElement, html, css, nothing } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { effect } from '@preact/signals-core'
import { activeUserKey, userName, users, type UserSession } from '@beatzball/caribou-state'
import { readSessionEnds, SESSION_END_KEY, SESSION_END_EVENT } from '@beatzball/caribou-bluesky-client/session-diagnostics'
import { networkOf } from './_network.js'
import { spaClick } from './_spa-link.js'
import { switchToAccount } from './_switch-account.js'
import { fullHandle, networkLabel, orderAccounts } from './caribou-nav-rail.js'
import './caribou-button.js'
import './caribou-icon.js'
import './caribou-signout-form.js'

// Who is signed in, and the account menu's actions: the profile, a switch to
// each other stored account, Add account, and Sign out of this account only.
// Sign out is a native form, the same one the nav rail uses, so it works
// the same way.
@customElement('caribou-settings-account')
export class CaribouSettingsAccount extends LitElement {
  static override styles = css`
    :host { display: block; }
    .sr-only {
      position: absolute; width: 1px; height: 1px; overflow: hidden;
      clip-path: inset(50%); white-space: nowrap;
    }
    .who { display: flex; align-items: center; gap: var(--space-3); margin: 0 0 var(--space-3); }
    .avatar {
      width: 48px; height: 48px; flex: none; border-radius: var(--radius-md); object-fit: cover;
      background: var(--bg-2); color: var(--fg-1);
      display: inline-flex; align-items: center; justify-content: center;
      font-weight: 600; font-size: 1.25rem; text-transform: uppercase;
    }
    .avatar.round { border-radius: 50%; }
    .who-text { display: flex; flex-direction: column; min-width: 0; }
    .who-label { color: var(--fg-muted); font-size: 0.875em; }
    .who-name { color: var(--fg-0); font-weight: 600; overflow-wrap: anywhere; }
    .who-acct { color: var(--fg-1); font-size: 0.875em; overflow-wrap: anywhere; }
    ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-1); }
    a, button {
      display: flex; align-items: center; gap: var(--space-2);
      width: 100%; min-height: 44px; padding: 0 var(--space-3); box-sizing: border-box;
      color: var(--fg-1); text-decoration: none; border-radius: var(--radius-md);
      background: transparent; border: 0; cursor: pointer; font: inherit; text-align: left;
      /* A handle is one long word: at the largest text size "Sign out of
         @alice@example.social" is wider than a 320px phone. It breaks
         inside the handle instead. */
      overflow-wrap: anywhere;
    }
    a:hover, button:hover { background: var(--bg-1); color: var(--fg-0); }
    .signout { color: var(--danger); }
    /* "Switch to" is the shared button, shaped like the rows around it. */
    caribou-button.switch {
      display: flex; width: 100%;
      --caribou-button-size: 44px; --caribou-button-bg: transparent; --caribou-button-fg: var(--fg-1);
    }
    caribou-button.switch::part(button) {
      justify-content: flex-start; gap: var(--space-2);
      padding: 0 var(--space-3); border: 0; text-align: left; overflow-wrap: anywhere;
    }
    caribou-button.switch::part(button):hover { background: var(--bg-1); color: var(--fg-0); }
    form { display: contents; }
    caribou-icon { font-size: 1.25rem; flex: none; }
  `

  @state() private accounts: UserSession[] = []
  @state() private activeKey: string | null = null
  private stop?: () => void
  @state() private sessionEnd = ''
  private readSessionEnd = () => {
    const entry = readSessionEnds().at(-1)
    this.sessionEnd = entry
      ? `${entry.time}: ${entry.errorClass}: ${entry.message}; HTTP=${entry.status ?? 'none'}; online=${entry.online ?? 'unknown'}; visibility=${entry.visibility}`
      : ''
  }
  private onStorage = (event: StorageEvent) => {
    if (event.key === SESSION_END_KEY || event.key === null) this.readSessionEnd()
  }

  override firstUpdated() {
    this.readSessionEnd()
  }

  override connectedCallback() {
    super.connectedCallback()
    if (typeof window === 'undefined') return
    window.addEventListener(SESSION_END_EVENT, this.readSessionEnd)
    window.addEventListener('storage', this.onStorage)
    this.stop = effect(() => {
      this.accounts = orderAccounts(users.value.values(), activeUserKey.value)
      this.activeKey = activeUserKey.value
    })
  }

  override disconnectedCallback() {
    if (typeof window !== 'undefined') {
      window.removeEventListener(SESSION_END_EVENT, this.readSessionEnd)
      window.removeEventListener('storage', this.onStorage)
    }
    this.stop?.()
    this.stop = undefined
    super.disconnectedCallback()
  }

  private renderAvatar(user: UserSession) {
    const a = user.account
    const src = a ? a.avatarStatic || a.avatar : ''
    const shape = networkOf(user) === 'bluesky' ? 'avatar round' : 'avatar'
    if (src) return html`<img class=${shape} src=${src} alt="" width="48" height="48" decoding="async" />`
    return html`<span class=${shape} aria-hidden="true">${userName(user).charAt(0)}</span>`
  }

  override render() {
    const current = this.accounts.find((u) => u.userKey === this.activeKey)
    const diagnostic = this.sessionEnd ? html`<p data-session-end>Last Bluesky session end: ${this.sessionEnd}</p>` : nothing
    if (!current) return diagnostic
    const others = this.accounts.filter((u) => u !== current)
    return html`
      <div>
        <p class="who">
          ${this.renderAvatar(current)}
          <span class="who-text">
            <span class="who-label">Signed in as</span>
            <span class="who-name">${current.account?.displayName || userName(current)}</span>
            <span class="who-acct">${fullHandle(current)}${networkLabel(current)}</span>
          </span>
        </p>
        ${diagnostic}
        <ul>
          <li><a href="/@me" @click=${spaClick}><caribou-icon name="user"></caribou-icon>Your profile</a></li>
          ${others.map((u) => html`<li><caribou-button class="switch" @click=${() => { void switchToAccount(u.userKey) }}
            ><caribou-icon name="users"></caribou-icon>Switch to ${fullHandle(u)}${networkLabel(u)}</caribou-button></li>`)}
          <li><a href="/?add" @click=${spaClick}><caribou-icon name="userPlus"></caribou-icon>Add account</a></li>
          <li>
            <caribou-signout-form>
              <form action="/api/signout" method="post">
                <!-- Native: sign-out must work with JavaScript off. -->
                <button type="submit" class="signout"><caribou-icon name="logOut"></caribou-icon>Sign out of ${fullHandle(current)}${networkLabel(current)}</button>
              </form>
            </caribou-signout-form>
          </li>
        </ul>
      </div>
    `
  }
}
