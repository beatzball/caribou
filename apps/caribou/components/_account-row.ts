// One account in a list: the People tab of search and the follower lists.
// The host element renders again when `relationshipCache` or the Bluesky
// reader's moderation changes; a row reads both as it renders.
import { css, html, nothing } from 'lit'
import type { Account } from '@beatzball/caribou-mastodon-client'
import {
  activeClient, activeUser, isOwnAccount, relationshipFor, relationshipKnown, toggleFollow,
} from '@beatzball/caribou-state'
import { accountPath } from './_profile-path.js'
import { spaClick } from './_spa-link.js'
import { avatarShape } from './_network.js'
import { didOfUserKey } from './_bluesky-route.js'
import {
  UNREADABLE, blueskyDecisionSettled, coverNote, currentBlueskyReader, uiOf,
} from './_bluesky-moderation.js'
import './caribou-button.js'

export const accountRowStyles = css`
  ul { list-style: none; margin: 0; padding: 0; }
  li { border-bottom: 1px solid var(--border); }
  .account { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-3); }
  .who { display: flex; align-items: center; gap: var(--space-3); min-width: 0; flex: 1; color: inherit; text-decoration: none; }
  .who:hover .name { text-decoration: underline; }
  .avatar { width: 44px; height: 44px; flex: none; border-radius: var(--radius-md); object-fit: cover; background: var(--bg-2); }
  .avatar.round { border-radius: 50%; }
  .avatar.blurred { filter: blur(6px); }
  .names { display: flex; flex-direction: column; min-width: 0; }
  .name, .acct { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .name { color: var(--fg-0); font-weight: 600; }
  .acct { color: var(--fg-muted); font-size: 0.9em; }
  .covered .name { font-weight: normal; color: var(--fg-muted); white-space: normal; }
  caribou-button.follow { flex: none; }
  .more-row { display: flex; flex-direction: column; align-items: center; padding: var(--space-3); }
  .more-row .notice { padding: 0 0 var(--space-2); }
  .vh {
    position: absolute; width: 1px; height: 1px; overflow: hidden;
    clip-path: inset(50%); white-space: nowrap;
  }
`

const CHECKING_PERSON = 'Checking this account against your moderation settings…'

export interface PersonUi { hide: boolean; cover: string | null; blurAvatar: boolean }

// What the reader's moderation says about a Bluesky person row (README,
// "Bluesky search and hashtag page"). Fails closed: no decision covers.
export function personUi(a: Account): PersonUi {
  if (!a.bluesky) return { hide: false, cover: null, blurAvatar: false }
  const mod = a.bluesky.moderation ?? null
  const client = activeClient.peek()
  if (mod && !blueskyDecisionSettled({ viewerOf: currentBlueskyReader(client), moderation: mod }, client)) {
    return { hide: false, cover: CHECKING_PERSON, blurAvatar: true }
  }
  const list = mod ? uiOf(mod, 'profileList')! : UNREADABLE
  const avatar = mod ? uiOf(mod, 'avatar')! : UNREADABLE
  return { hide: list.filter, cover: list.blur ? `Someone (${coverNote(list)})` : null, blurAvatar: avatar.blur }
}

/**
 * The row. `host` is the server the account came from (its `acct` is
 * relative to it); `signedIn` says that the ids are the reader's server's,
 * so Follow can act on them. The caller leaves out a row with `ui.hide`.
 */
export function renderAccountRow(a: Account, from: { host: string; signedIn: boolean }, ui: PersonUi = personUi(a)) {
  // A Bluesky handle has no host.
  const acct = a.bluesky || a.acct.includes('@') || !from.host ? a.acct : `${a.acct}@${from.host}`
  const face = html`<img class=${`avatar ${avatarShape(a)}${ui.blurAvatar || ui.cover !== null ? ' blurred' : ''}`.trim()} src=${a.avatarStatic || a.avatar}
    alt="" width="44" height="44" loading="lazy" decoding="async" />`
  if (ui.cover !== null) {
    return html`<li class="account covered" data-account-id=${a.id}><span class="who">${face}
      <span class="names"><span class="name">${ui.cover}</span></span></span></li>`
  }
  return html`<li class="account" data-account-id=${a.id}>
    <a class="who" href=${accountPath(a, from.host)} @click=${spaClick}>
      ${face}
      <span class="names">
        <span class="name">${a.displayName || a.username}</span>
        <span class="acct">@${acct}</span>
      </span>
    </a>
    ${from.signedIn ? renderFollow(a, acct) : nothing}
  </li>`
}

// Shown once the relationship is known.
function renderFollow(a: Account, acct: string) {
  const user = activeUser.peek()
  if (!user) return nothing
  const own = a.bluesky ? a.bluesky.did === didOfUserKey(user.userKey) : isOwnAccount(user, a)
  if (own) return nothing
  const rel = relationshipFor(a.id)
  // Unknown fields (state README, A1): no button until the read fills them.
  if (!relationshipKnown(rel) || rel.blocking) return nothing
  const label = rel.following ? 'Following' : rel.requested ? 'Requested' : 'Follow'
  return html`<caribou-button class="follow" data-state=${label.toLowerCase()}
    variant=${label === 'Follow' ? 'primary' : 'secondary'}
    @click=${() => void toggleFollow(a)}>${label}<span class="vh"> @${acct}</span></caribou-button>`
}
