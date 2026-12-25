// The active account's network, on `<html>` as `data-network`: the nav's
// Home item shows the Mastodon or Bluesky icon with it, and the house when
// no account is active (`components/caribou-nav-rail.ts`).
//
// Two places set it. On a full page load the inline script in the head
// (`server/lib/network-head.ts`) sets it before the first paint, from
// storage, so the icon does not change once the page shows. After that,
// `startNetwork` (from `app-main.ts`) keeps it in step with the active
// account: a switch, a sign-in, a sign-out, a 401 that removes it. The tests
// run the head script and `loadFromStorage` on one table of cases.
//
// The server does not know the account, so it renders all three icons and
// a style picks one from the attribute. `<html>` is outside every Lit
// template, so the attribute does not touch hydration.
import { effect } from '@preact/signals-core'
import { activeUser } from '@beatzball/caribou-state'
import { NETWORK_ATTR } from '../server/lib/network-head.js'

export type NetworkMark = 'mastodon' | 'bluesky'

/** A session's network. A Mastodon entry may have no `network` (stored before Bluesky). */
export function networkOf(user: { network?: string }): NetworkMark {
  return user.network === 'bluesky' ? 'bluesky' : 'mastodon'
}

/**
 * The class of an avatar: `round` for a Bluesky account, and a square (the
 * component's own radius) for Mastodon. From the account alone, so the
 * server and the first client render agree.
 */
export function avatarShape(of: { bluesky?: unknown } | null | undefined): 'round' | '' {
  return of?.bluesky ? 'round' : ''
}

/** Puts the network on `<html>`; null removes the attribute. */
export function applyNetwork(doc: Document, network: NetworkMark | null): void {
  if (network) doc.documentElement.setAttribute(NETWORK_ATTR, network)
  else doc.documentElement.removeAttribute(NETWORK_ATTR)
}

/** Applies the active account's network now and on every change. Returns a stop function. */
export function startNetwork(doc: Document): () => void {
  return effect(() => {
    const user = activeUser.value
    applyNetwork(doc, user ? networkOf(user) : null)
  })
}
