import { LitElement, html, css, nothing } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { effect } from '@preact/signals-core'
import type { Capabilities, Network } from '@beatzball/caribou-mastodon-client'
import {
  activeClient, activeUserKey, UNREAD_CAP, unreadNotificationCount, userName, users, type UserSession,
} from '@beatzball/caribou-state'
import { PACKAGE_VERSION } from '../server/build-meta.generated.js'
import { networkOf } from './_network.js'
import { spaClick } from './_spa-link.js'
import { switchToAccount } from './_switch-account.js'
import type { IconName } from './caribou-icon.js'
import './caribou-button.js'
import './caribou-changelog-dot.js'
import './caribou-icon.js'
import './caribou-menu.js'
import './caribou-signout-form.js'

// `more`: on a phone the item lives in the More menu instead of the bar.
// `dot`: the item carries the changelog's unread dot (`<caribou-changelog-dot>`).
// `signedIn`: the item shows only while an account is signed in.
// `needs`: the item shows only when the active account's network has it.
// `notOn`: the item hides while an account on that network is active, for a
// feature not built for it yet (no item uses it now).
// `onlyOn`: the item shows only while an account on that network is active,
// and so never before mount (Feeds, #194).
// `network`: the item's icon is the active account's network, and `icon`
// with no account (Home).
interface NavItem {
  label: string; icon: IconName; href: string; more?: boolean; dot?: boolean; signedIn?: boolean
  network?: boolean
  needs?: 'localTimeline' | 'publicTimeline'
  notOn?: Network
  onlyOn?: Network
}

// The items above New post. DOM order is the visual order at every width,
// so Tab and the picture agree: the phone bar reads Home, Local, …, New
// post, Profile, More once the `more` items are hidden.
const ITEMS: NavItem[] = [
  { label: 'Home',    icon: 'home',  href: '/home', network: true },
  { label: 'Local',   icon: 'users', href: '/local', needs: 'localTimeline' },
  { label: 'Notifications', icon: 'bell', href: '/notifications' },
  { label: 'Search',  icon: 'search', href: '/search', more: true },
  { label: 'Public',  icon: 'globe', href: '/public', more: true, needs: 'publicTimeline' },
  { label: 'Feeds', icon: 'hash', href: '/feeds', more: true, signedIn: true, onlyOn: 'bluesky' },
  { label: 'Bookmarks', icon: 'bookmark', href: '/bookmarks', more: true },
  { label: 'Lists', icon: 'list', href: '/lists', more: true, signedIn: true },
  { label: 'Settings', icon: 'settings', href: '/settings', more: true, dot: true },
]

// Whether the item is the page shown: its own path, or for Profile and
// Lists a page under it (a post of mine, one of my lists).
function isCurrent(it: NavItem, active: string): boolean {
  if (it.href === active) return true
  if (it.href === '/@me') return active.startsWith('/@me')
  return it.href === '/lists' && active.startsWith('/lists/')
}

// The small footer, beside the page only: on a phone and in the narrow rail
// Settings has the version and the changelog.
const REPO_URL = 'https://github.com/beatzball/caribou'
const FOOT = [
  { label: 'Keyboard shortcuts', href: '/settings#keyboard' },
  { label: 'Changelog', href: '/changelog' },
  { label: 'Privacy', href: '/privacy' },
  { label: 'About', href: '/about' },
]

const PROFILE: NavItem = { label: 'Profile', icon: 'user', href: '/@me' }

/**
 * The handle that names the account anywhere: `@name@server` on Mastodon,
 * `@handle` on Bluesky.
 */
export function fullHandle(user: Pick<UserSession, 'userKey' | 'account' | 'server'> & { network?: string; handle?: string }): string {
  return user.network === 'bluesky' ? `@${userName(user)}` : `@${userName(user)}@${user.server}`
}

// "Sign out of @…". A Mastodon account keeps the plain text; a Bluesky one
// adds its network (in an element: happy-dom misplaces a binding at the top
// level of a nested template).
function signOutLabel(user: UserSession) {
  if (user.network !== 'bluesky') return `Sign out of ${fullHandle(user)}`
  return html`<span>Sign out of ${fullHandle(user)}${networkLabel(user)}</span>`
}

/**
 * ", Bluesky" for a Bluesky account, read by assistive technology only: the
 * network icon is hidden from it, and `alice@example.social` and
 * `alice.example.social` look alike (spec 5.6). Nothing for Mastodon.
 */
export function networkLabel(user: { network?: string } | null | undefined) {
  return user?.network === 'bluesky' ? html`<span class="sr-only">, Bluesky</span>` : nothing
}

/** The stored accounts, the active one first, the rest in stored order. */
export function orderAccounts(all: Iterable<UserSession>, active: string | null): UserSession[] {
  const list = [...all]
  const current = list.filter((u) => u.userKey === active)
  return [...current, ...list.filter((u) => u.userKey !== active)]
}

function openCompose(e: Event) {
  window.dispatchEvent(new CustomEvent('caribou:compose', { detail: { invoker: e.currentTarget } }))
}

@customElement('caribou-nav-rail')
export class CaribouNavRail extends LitElement {
  static override styles = css`
    :host { display: block; }
    nav { display: flex; flex-direction: column; gap: var(--space-2); padding: var(--space-3); }
    a, .signout-btn {
      display: flex; align-items: center; gap: var(--space-2);
      padding: var(--space-2) var(--space-3);
      color: var(--fg-1); text-decoration: none; border-radius: var(--radius-md);
      box-sizing: border-box;
    }
    .signout-btn {
      width: 100%;
      background: transparent; border: 0; cursor: pointer;
      font: inherit; text-align: left;
    }
    .switch-btn {
      width: 100%; color: var(--fg-1); border-radius: var(--radius-md); box-sizing: border-box;
      background: transparent; border: 0; cursor: pointer; font: inherit; text-align: left;
    }
    a:hover, .signout-btn:hover, .switch-btn:hover { background: var(--bg-1); }
    a[aria-current="page"] { background: var(--bg-2); color: var(--fg-0); }
    /* Not the same as current: the shown page keeps its look, the tapped
       item gets an accent underline until its page arrives. */
    a[data-pending] { color: var(--fg-0); box-shadow: inset 0 -2px 0 var(--accent); }
    .signout-form { display: contents; }
    /* Composing needs a session and JS. The server never sets
       can-compose, so without both the button is not shown at all. */
    .compose-btn { display: none; width: 100%; }
    :host([can-compose]) .compose-btn { display: flex; }
    /* The rail's rows are left-aligned icon + label; the button centers. */
    .compose-btn::part(button) { justify-content: flex-start; }
    :host([signed-out]) caribou-signout-form,
    :host([signed-out]) .signed-in-only { display: none; }
    .icon { font-size: 1.25rem; flex-shrink: 0; }
    /* A network item has three icons, and the custom properties that
       server/lib/network-head.ts sets from <html> show one, from the first
       paint: the active account's network, or with none the item's own. */
    .net-none { display: var(--caribou-net-none, inline-flex); }
    .net-mastodon { display: var(--caribou-net-mastodon, none); }
    .net-bluesky { display: var(--caribou-net-bluesky, none); }
    /* The icon and the count share one box, so the badge can sit on the
       icon's corner when the label is hidden. */
    .icon-wrap { position: relative; display: inline-flex; }
    .more-trigger { display: inline-flex; }
    .badge {
      position: absolute; top: -6px; right: -8px;
      min-width: 1rem; height: 1rem; padding: 0 0.25rem; box-sizing: border-box;
      border-radius: 0.5rem; background: var(--accent); color: var(--accent-fg);
      font-size: 0.6875rem; font-weight: 600; line-height: 1rem; text-align: center;
    }
    .sr-only {
      position: absolute; width: 1px; height: 1px; overflow: hidden;
      clip-path: inset(50%); white-space: nowrap;
    }

    /* The account plate, at the top of the rail. The server does not know
       the accounts, so it renders an empty avatar and empty lines that the
       client fills in: the box is the same before and after. The head
       script (server/lib/network-head.ts) says before the first paint
       whether an account is active and on which network, so the plate, its
       word and its avatar's shape are there from the first frame, and
       nothing below it moves. With JavaScript off it always shows: its
       menu has Sign out. */
    .account { display: var(--caribou-plate, none); flex: none; }
    @media (scripting: none) { .account { display: flex; } }
    .account::part(trigger) {
      flex: 1; min-width: 0; justify-content: flex-start; gap: var(--space-2);
      padding: var(--space-2); color: var(--fg-1); background: var(--bg-1); text-align: left;
    }
    .account::part(trigger):hover { background: var(--bg-2); }
    .plate-text { display: flex; flex-direction: column; flex: 1; min-width: 0; font-size: 0.8125rem; line-height: 1.35; }
    /* One line each, whatever the name's length: the menu has it in full. */
    .plate-line { display: block; min-height: 1.35em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .plate-net { display: flex; align-items: center; gap: var(--space-1); color: var(--fg-0); font-size: 1rem; font-weight: 600; }
    .plate-net caribou-icon { margin-left: auto; font-size: 1rem; color: var(--fg-1); }
    .account > .who { flex: 1; }
    .account > .who .avatar { border-radius: var(--caribou-plate-avatar, var(--radius-md)); }
    .who { display: flex; align-items: center; gap: var(--space-2); min-width: 0; }
    .avatar {
      width: 32px; height: 32px; flex: none; border-radius: var(--radius-md); object-fit: cover;
      background: var(--bg-2); color: var(--fg-1);
      display: inline-flex; align-items: center; justify-content: center;
      font-weight: 600; font-size: 0.875rem; text-transform: uppercase;
    }
    .avatar.round { border-radius: 50%; }
    .who-text { display: flex; flex-direction: column; min-width: 0; line-height: 1.25; }
    .who-name, .who-acct {
      display: block; min-height: 1.25em;
      overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    }
    .who-name { color: var(--fg-0); font-weight: 600; }
    .who-acct { font-size: 0.875em; color: var(--fg-1); }
    .check { margin-left: auto; padding-left: var(--space-2); color: var(--accent); }
    .sep { border-top: 1px solid var(--border); margin: var(--space-1) 0; }
    .menu-item caribou-icon { pointer-events: none; }
    caribou-menu .account-item { min-height: 48px; }
    caribou-menu .account-item .who-text { text-align: left; }

    /* Below desktop the rail shows icons only. The label stays in the
       accessibility tree, clipped rather than display: none, because it is
       each control's only name: the icon is aria-hidden. */
    @media (max-width: 1023px) {
      .label {
        position: absolute; width: 1px; height: 1px; overflow: hidden;
        clip-path: inset(50%); white-space: nowrap;
      }
      /* The account button collapses to its avatar. The text is clipped,
         not display: none, so the button's name still says who is signed in. */
      .account .plate-text {
        position: absolute; width: 1px; height: 1px; overflow: hidden;
        clip-path: inset(50%); white-space: nowrap;
      }
    }

    /* Medium: shell drops to a 56px nav column. Center icons so the
       selected-state background fills the column. */
    @media (min-width: 768px) and (max-width: 1023px) {
      nav { padding: var(--space-2); }
      a, .signout-btn, .compose-btn::part(button) { justify-content: center; padding: var(--space-2); }
      /* No gap: the changelog dot's empty text is an item too, and its gap
         would push the Settings icon off the center. */
      nav > a { gap: 0; }
      .account::part(trigger) { justify-content: center; padding: var(--space-1); min-inline-size: 0; }
      .account > .who { flex: none; }
      .foot { display: none; }
      /* The column is 56px, so an item is 40px wide: the icons stop growing
         at 22px (with the 8px padding and New post's 1px border). They are
         21.25px at the default text size. */
      .icon { font-size: min(1.25rem, 22px); }
    }

    /* Beside the page, the rail stays in view. */
    @media (min-width: 768px) {
      /* A short window cannot fit every row; the rail then scrolls on its
         own, so every item stays reachable. */
      nav {
        position: sticky; top: 0; box-sizing: border-box;
        height: 100vh; height: 100dvh;
        overflow-y: auto;
      }
    }

    /* Mobile: nav becomes a fixed bottom bar; row-flex.
       Items are 44px square, the touch size iOS asks for. The bar keeps
       clear of the home indicator: on iOS Safari a tap at the very bottom
       edge can bring back the browser toolbar instead of reaching the page.
       The inset is 0 unless the viewport meta says viewport-fit=cover. */
    @media (max-width: 767px) {
      /* The z-index keeps the bar above positioned parts of the page (card
         and media images), which come later in the DOM and would paint over
         it and take its taps. It stays under the toaster and update notice.
         It also makes the bar a stacking context: where there is no Popover
         API (Safari < 17, Firefox < 125) the More menu's panel stays at this
         level too, so a toast can cover it. */
      nav { flex-direction: row; justify-content: space-around;
            position: fixed; bottom: 0; left: 0; right: 0; z-index: 2;
            background: var(--bg-1); border-top: 1px solid var(--border); padding: var(--space-2);
            padding-bottom: calc(var(--space-2) + env(safe-area-inset-bottom, 0px));
            padding-left: calc(var(--space-2) + env(safe-area-inset-left, 0px));
            padding-right: calc(var(--space-2) + env(safe-area-inset-right, 0px)); }
      a, .signout-btn, .compose-btn::part(button) {
        min-width: 44px; min-height: 44px; padding: var(--space-2); justify-content: center;
      }
      /* One item among the others in the bar, not a full-width row. */
      .compose-btn { width: auto; }
      /* The icons stop growing at 26px, so every item stays 44px at every
         text size (26px, the 8px padding and New post's 1px border) and the
         bar stays 61px: the page's bottom padding, scroll-padding-bottom
         (base-head.ts) and the More menu's place count on it. The bar shows
         no text, so nothing to read gets smaller. */
      .icon, .more::part(icon) { font-size: min(1.25rem, 26px); }
    }

    .foot { margin-top: auto; padding: var(--space-3) var(--space-2) 0; color: var(--fg-muted); font-size: 0.8125rem; }
    .foot ul { list-style: none; display: flex; flex-wrap: wrap; gap: 0 var(--space-3); margin: 0; padding: 0; }
    .foot a { display: inline-block; padding: var(--space-1) 0; color: inherit; border-radius: var(--radius-sm); }
    .foot a:hover { color: var(--fg-0); background: none; text-decoration: underline; }
    .foot p { display: flex; align-items: center; gap: var(--space-1); margin: var(--space-1) 0 0; }

    /* The phone bar holds five items and More; the rest move into the
       More menu. Each item is in the DOM twice, once in the rail and once
       in the menu, and display: none keeps the hidden copy out of the
       accessibility tree, so a name is never heard twice. */
    .more { display: none; }
    /* The bar hides the rail's copy of a moved item, so More shows its
       current and pending marks. */
    .more[data-current]::part(trigger) { background: var(--bg-2); color: var(--fg-0); }
    .more[data-pending]::part(trigger) { color: var(--fg-0); box-shadow: inset 0 -2px 0 var(--accent); }
    caribou-menu .menu-item {
      display: flex; align-items: center; justify-content: flex-start; gap: var(--space-2);
      width: 100%; min-height: 44px; padding: var(--space-2) var(--space-3);
    }
    @media (max-width: 767px) {
      .in-more, .account, .foot { display: none; }
      .more {
        display: inline-flex;
        /* Above the bar and clear of the iOS edges. The bar is a 44px item,
           its padding and its 1px top border; the last --space-2 is the gap. */
        --caribou-menu-bottom: calc(44px + 3 * var(--space-2) + 1px + env(safe-area-inset-bottom, 0px));
        --caribou-menu-right: calc(var(--space-2) + env(safe-area-inset-right, 0px));
      }
    }
  `

  @property({ reflect: true }) current = ''

  // The server does not know the request path, so it renders no active item
  // unless `current` is set. Reading `location` in render() would make the
  // first client render differ from the server's; it is read after the first
  // update instead.
  @state() private path = ''

  private _unsubscribe?: () => void

  // The router keeps the old page, and this rail with it, on screen until the
  // next page has fetched its data and rendered — up to seconds on a phone.
  // It fires popstate the moment a link is followed, so the tapped item gets a
  // pending look at once instead of looking like the tap was lost.
  // `aria-current` stays on the page that is shown. The swap removes this rail
  // with its page, also when the next page's data fails (it renders without
  // it). A page chunk that fails to load — a stale client after a deploy —
  // rejects in the router and leaves this rail, so a rejection clears the mark.
  @state() private pending = ''

  // Always 0 on the server and in the first client render: the count needs
  // the session, which only the browser has. The count can be in before this
  // rail hydrates (a fast reply, or a page swap), so it waits for firstUpdated.
  @state() private unread = 0

  // The stored accounts and the active key. Empty on the server and in the
  // first client render, which must match it: the accounts are in
  // localStorage. Filled in by firstUpdated and then kept in step.
  @state() private accounts: UserSession[] = []
  @state() private activeKey: string | null = null

  // What the active account's network can do. Null on the server and in the
  // first client render, which then show every item: the server does not
  // know the account. Filled in by firstUpdated and then kept in step.
  @state() private caps: Capabilities | null = null

  private _onPopState = () => {
    const to = window.location.pathname
    this.pending = to === (this.current || this.path) ? '' : to
  }

  private _onRejection = () => { this.pending = '' }

  override connectedCallback() {
    super.connectedCallback()
    this._unsubscribe = effect(() => {
      this.toggleAttribute('signed-out', activeUserKey.value === null)
      this.toggleAttribute('can-compose', activeUserKey.value !== null)
      // Read on every run so the effect keeps following the count, but
      // shown only after the first update, which hydrates the server's 0.
      const unread = unreadNotificationCount.value
      const all = users.value
      const key = activeUserKey.value
      const caps = activeClient.value?.capabilities ?? null
      if (this.hasUpdated) {
        this.unread = unread
        this.readAccounts(all, key)
        this.caps = caps
      }
    })
    window.addEventListener('popstate', this._onPopState)
    window.addEventListener('unhandledrejection', this._onRejection)
  }

  override disconnectedCallback() {
    this._unsubscribe?.()
    this._unsubscribe = undefined
    window.removeEventListener('popstate', this._onPopState)
    window.removeEventListener('unhandledrejection', this._onRejection)
    super.disconnectedCallback()
  }

  protected override firstUpdated() {
    this.path = window.location.pathname
    this.unread = unreadNotificationCount.value
    this.readAccounts(users.value, activeUserKey.value)
    this.caps = activeClient.value?.capabilities ?? null
  }

  // The items the active account's network has; before mount, all of them
  // but the ones for one network only.
  private shown(items: NavItem[]): NavItem[] {
    const caps = this.caps
    if (!caps) return items.filter((it) => !it.onlyOn)
    return items.filter((it) => (!it.needs || caps[it.needs]) && it.notOn !== caps.network
      && (!it.onlyOn || it.onlyOn === caps.network))
  }

  private readAccounts(all: Map<string, UserSession>, key: string | null) {
    this.accounts = orderAccounts(all.values(), key)
    this.activeKey = key
  }

  private get activeAccount(): UserSession | null {
    return this.accounts.find((u) => u.userKey === this.activeKey) ?? null
  }

  // The count is shown on the icon and read after the label, so the link's
  // name stays its label: "Notifications, 3 unread".
  private renderIcon(it: NavItem) {
    if (it.network) return this.renderNetworkIcons(it)
    const icon = html`<caribou-icon class="icon" name=${it.icon}></caribou-icon>`
    if (it.dot) return this.withDot(icon)
    if (it.href !== '/notifications' || this.unread === 0) return icon
    return html`<span class="icon-wrap">${icon}<span class="badge" aria-hidden="true">${this.unreadLabel()}</span></span>`
  }

  // All three, on the server and the client alike: the server does not know
  // the account. The page's style shows one (see .net-none above).
  private renderNetworkIcons(it: NavItem) {
    return html`<caribou-icon class="icon net-none" name=${it.icon}></caribou-icon><caribou-icon
      class="icon net-mastodon" name="brandMastodon"></caribou-icon><caribou-icon
      class="icon net-bluesky" name="brandBluesky"></caribou-icon>`
  }

  private renderUnreadText(it: NavItem) {
    if (it.href !== '/notifications' || this.unread === 0) return nothing
    return html`<span class="sr-only">, ${this.unreadLabel()} unread</span>`
  }

  // The dot is always in the markup, server and client alike; it draws
  // itself only after its first update, over the icon's corner.
  private withDot(icon: unknown) {
    return html`<span class="icon-wrap">${icon}<caribou-changelog-dot></caribou-changelog-dot></span>`
  }

  // A moved item's dot is out of sight in the closed menu, so the trigger
  // carries it too, with its words read after "More".
  private renderMoreTrigger() {
    return html`<span slot="trigger" class="more-trigger">${this.withDot(
      html`<caribou-icon class="icon" name="ellipsis"></caribou-icon>`)}<caribou-changelog-dot
      text></caribou-changelog-dot></span>`
  }

  private unreadLabel(): string {
    return this.unread >= UNREAD_CAP ? `${UNREAD_CAP}+` : String(this.unread)
  }

  private renderItem(it: NavItem, active: string) {
    const isActive = isCurrent(it, active)
    const isPending = it.href === this.pending || (it.href === '/@me' && this.pending.startsWith('/@me/'))
    return html`<a href=${it.href} aria-current=${isActive ? 'page' : nothing}
      class=${[it.more ? 'in-more' : '', it.signedIn ? 'signed-in-only' : ''].join(' ').trim() || nothing} ?data-pending=${isPending} aria-busy=${isPending ? 'true' : nothing} @click=${spaClick}
      >${this.renderIcon(it)}<span class="label">${it.label}</span>${this.renderUnreadText(it)}${it.dot
        ? html`<caribou-changelog-dot text></caribou-changelog-dot>` : nothing}</a>`
  }

  // An account not loaded yet (only the active one is loaded, on each page
  // load) shows its first letter. The empty one is the server's placeholder.
  private renderAvatar(user: UserSession | null) {
    const shape = user && networkOf(user) === 'bluesky' ? 'avatar round' : 'avatar'
    const a = user?.account
    const src = a ? a.avatarStatic || a.avatar : ''
    if (src) return html`<img class=${shape} src=${src} alt="" width="32" height="32" decoding="async" />`
    return html`<span class=${shape} aria-hidden="true">${user ? userName(user).charAt(0) : ''}</span>`
  }

  private renderWho(user: UserSession, before: string) {
    const name = user.account?.displayName || userName(user)
    return [this.renderAvatar(user), html`<span class="who-text"><span class="sr-only">${before} </span><span class="who-name">${name}</span>
      <span class="who-acct">${fullHandle(user)}${networkLabel(user)}</span></span>`]
  }

  // The account plate. Both network words are in the markup, as the Home
  // item's icons are, and the page's style shows one. A handle is drawn on
  // two lines (the name, then the server) and read as one.
  private renderPlate() {
    const user = this.activeAccount
    const full = user ? fullHandle(user) : ''
    // "@alice@example.social" breaks at its second @, "@alice.bsky.social"
    // at its first dot.
    const cut = full ? full.slice(1).search(user && networkOf(user) === 'bluesky' ? /\./ : /@/) + 1 : 0
    const at = cut > 0 ? cut : full.length
    return html`<span slot="trigger" class="who">${this.renderAvatar(user)}<span
      class="plate-text"><span class="plate-net"><span class="net-mastodon">Mastodon</span><span
      class="net-bluesky">Bluesky</span><caribou-icon name="chevronDown"></caribou-icon></span><span
      class="sr-only">${full}</span><span class="plate-line" aria-hidden="true">${full.slice(0, at)}</span><span
      class="plate-line" aria-hidden="true">${full.slice(at)}</span></span></span>`
  }

  private renderFoot() {
    return html`<div class="foot">
      <ul>${FOOT.map((l) => html`<li><a href=${l.href} @click=${spaClick}>${l.label}</a></li>`)}
        <li><a href=${REPO_URL} rel="noopener" target="_blank">GitHub</a></li></ul>
      <p><img src="/logo.png" alt="" width="16" height="16" />Caribou v${PACKAGE_VERSION}</p>
    </div>`
  }

  // The account list, Add account and Sign out: the account menu's items,
  // and on a phone the end of the More menu. The current account is first,
  // with a check, and goes to its profile; another account switches to it,
  // which reloads the page as that account.
  //
  // "Add account" goes to `/?add`, the add-account form (a sign-in that
  // keeps the accounts already stored).
  //
  // A list of one-element templates, not one template with several roots:
  // happy-dom misplaces a binding at the top level of a template, so the
  // tests would see the values in the wrong places.
  private renderAccountItems() {
    const current = this.activeAccount
    return [
      // Native buttons below: "Switch to" is a <caribou-menu> item, and
      // sign-out must work with JavaScript off.
      ...this.accounts.map((u) => u.userKey === this.activeKey
        ? html`<a href="/@me" class="menu-item account-item signed-in-only" aria-current="true"
            @click=${spaClick}>${this.renderWho(u, 'Signed in as')}<caribou-icon class="check"
            name="check"></caribou-icon></a>`
        : html`<button type="button" class="switch-btn menu-item account-item signed-in-only"
            @click=${() => { void switchToAccount(u.userKey) }}>${this.renderWho(u, 'Switch to')}</button>`),
      html`<a href="/?add" class="menu-item signed-in-only" @click=${spaClick}
        ><caribou-icon class="icon" name="userPlus"></caribou-icon>Add account</a>`,
      html`<caribou-signout-form>
        <form action="/api/signout" method="post" class="signout-form">
          <button type="submit" class="signout-btn menu-item">
            <caribou-icon class="icon" name="logOut"></caribou-icon>${current
              ? signOutLabel(current) : 'Sign out'}
          </button>
        </form>
      </caribou-signout-form>`,
    ]
  }

  override render() {
    const active = this.current || this.path
    const items = this.shown(ITEMS)
    const moved = items.filter((it) => it.more)
    return html`
      <nav aria-label="Primary">
        <caribou-menu class="account signed-in-only" label="Accounts" anchored>
          ${this.renderPlate()}
          ${this.renderAccountItems()}
        </caribou-menu>
        ${items.map((it) => this.renderItem(it, active))}
        <caribou-button variant="primary" class="compose-btn" @click=${openCompose}
          ><caribou-icon class="icon" name="squarePen"></caribou-icon><span class="label">New post</span></caribou-button>
        ${this.renderItem(PROFILE, active)}
        <caribou-menu class="more" icon="ellipsis" label="More"
          ?data-current=${moved.some((it) => isCurrent(it, active))}
          ?data-pending=${moved.some((it) => it.href === this.pending)}>
          ${moved.some((it) => it.dot) ? this.renderMoreTrigger() : nothing}
          ${moved.map((it) => html`<a href=${it.href} class=${it.signedIn ? 'menu-item signed-in-only' : 'menu-item'}
            aria-current=${isCurrent(it, active) ? 'page' : nothing} @click=${spaClick}
            >${it.dot ? this.withDot(html`<caribou-icon class="icon" name=${it.icon}></caribou-icon>`)
              : html`<caribou-icon class="icon" name=${it.icon}></caribou-icon>`}${it.label}${it.dot
              ? html`<caribou-changelog-dot text></caribou-changelog-dot>` : nothing}</a>`)}
          <div class="sep signed-in-only" aria-hidden="true"></div>
          ${this.renderAccountItems()}
        </caribou-menu>
        ${this.renderFoot()}
      </nav>
    `
  }
}
