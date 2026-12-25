import { activeClient, activeUser, loadReaderView } from '@beatzball/caribou-state'
import type { CaribouClient, Status } from '@beatzball/caribou-mastodon-client'

// The page sets the instance its data came from on the shell, and a list or
// card sits inside other elements' shadow roots, so walk up through each
// shadow host until a shell is found.
export function findShell(from: Element): Element | null {
  let el: Element | null = from
  while (el) {
    const shell = el.closest('caribou-app-shell')
    if (shell) return shell
    const root = el.getRootNode()
    el = root instanceof ShadowRoot ? root.host : null
  }
  return null
}

/**
 * The reader's client when their account is on `instance` (a bare host), else
 * null. Only then do the page's status ids mean anything to the reader's
 * server, so only then may their token read them. `instance` is a Mastodon
 * server; only a Mastodon client matches it. Client only.
 */
export function readerClientFor(instance: string): CaribouClient | null {
  const client = activeClient.peek()
  const server = activeUser.peek()?.server
  if (!client || !server || !instance || instance.toLowerCase() !== server.toLowerCase()) return null
  return client.capabilities.network === 'mastodon' ? client : null
}

/**
 * Whether Mastodon posts from `instance` (a bare host) are not from the
 * reader's own server; a signed-out reader has none. Such posts stay out of
 * the shared status cache, and their cards do not read it: the cache is keyed
 * by id, and an id names another post there (README, "Post addresses").
 * An empty `instance` is a page that did not say, and counts as the reader's.
 */
export function isElsewhere(instance: string): boolean {
  return instance !== '' && readerClientFor(instance) === null
}

/**
 * Asks the reader's server for its own copy of posts the page server
 * rendered without a token, so the reader's filters apply to them. Only
 * when the posts came from the reader's server (`instance`, a bare host):
 * status ids mean nothing on another one. Client only; no session, no-op.
 */
export function loadReaderViewFrom(instance: string, statuses: readonly Status[]): void {
  const client = readerClientFor(instance)
  if (!client) return
  // A Bluesky post's id means nothing to a Mastodon server, so it is never
  // sent there (a Bluesky page in a shell whose cookie names this server).
  const ours = statuses.filter((s) => !s.bluesky && !s.reblog?.bluesky)
  if (ours.length === 0) return
  void loadReaderView(ours, client)
}
