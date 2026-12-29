import { html, css } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { LitroPage, pageReset, type LitroLocation } from '@beatzball/litro/runtime'
import { definePageData } from '@beatzball/litro'
import { getQuery, getRouterParams, setResponseStatus } from 'nitro/h3'
import { activeClient, activeUserKey } from '@beatzball/caribou-state'
import { pinsInTime } from '@beatzball/caribou-mastodon-client'
import { resolveInstanceForRoute } from '../server/lib/resolve-instance.js'
import { shellInfo } from '../server/lib/shell-info.js'
import {
  fetchAccountByHandle, fetchAccountStatuses, fetchPinnedStatuses,
} from '../server/lib/mastodon-public.js'
import { getStorage } from '../server/lib/storage.js'
import { isMissing, pageError } from '../server/lib/page-error.js'
import { isRefusal } from '../server/lib/upstream-cache.js'
import { blueskySsrEnabled } from '../server/lib/bluesky-flag.js'
import type { ProfilePageData, ShellInfo } from '../server/lib/page-data-types.js'
import '../components/caribou-app-shell.js'
import '../components/caribou-auth-required.js'
import '../components/caribou-profile.js'
import { enterWithCache } from '../components/_page-cache.js'
import {
  blueskyActor, didOfUserKey, decodeSegment, rendersBluesky, replaceDidRoute, routeKey, routeOf, routeSegment, stillOn,
} from '../components/_bluesky-route.js'
import { isWholePost } from '../components/_post-route.js'
import { NO_UNAUTHENTICATED_NOTE } from '../components/_bluesky-moderation.js'
import type { SignedOutProfile } from '@beatzball/caribou-bluesky-client/moderation'

type Tab = 'posts' | 'replies' | 'media'

function parseTab(raw: unknown): Tab {
  return raw === 'replies' || raw === 'media' ? raw : 'posts'
}

// `hidden`: a Bluesky account that asked not to be seen signed out (spec
// 8.3); the data has no handle. `not-found`: a Bluesky route whose DID or
// handle is not well formed; nothing was fetched. `deferred`: the public
// AppView rate limited the server (#187); the page is the loading shell and
// the browser reads `appview` itself after hydration. No handle either: the
// server did not learn whether the account is hidden. `refused`: a
// Mastodon server (`host`) refused this server (a 401 or a 403); the page is
// the loading shell, and the browser asks the reader's own server.
export type HandlePageData = (
  | ProfilePageData | { kind: 'hidden' } | { kind: 'not-found' } | { kind: 'deferred'; appview: string }
  | { kind: 'refused'; host: string }
) & { shell: ShellInfo; handle: string }

export const pageData = definePageData<HandlePageData>(async (event) => {
  const params = getRouterParams(event) as { handle?: string }
  // Decoded as the client decodes it (`routeSegment`), so both sides read one route.
  const handle = decodeSegment(String(params.handle ?? ''))
  const resolution = await resolveInstanceForRoute(event, { handle }, { storage: getStorage() })
  const shell: ShellInfo = shellInfo(resolution)
  // /@me is auth-required (Plan 3 design §8.8): the user's own profile is
  // gated by the access token that lives only in localStorage, so the server
  // never performs a public lookup for `me`. It renders a placeholder; the
  // page swaps in the real profile on the client, the way /home does.
  if (handle === 'me') return { kind: 'auth-required', shell, handle } as HandlePageData
  const query = getQuery(event)
  const tab = parseTab(query.tab)
  const maxId = typeof query.max_id === 'string' ? query.max_id : undefined
  // A Bluesky route (spec 8.4; README, "Bluesky SSR"), unless the kill
  // switch is off.
  const route = routeOf(handle)
  // The switch is read before the import: with it off, no SDK load.
  if (route.network === 'bluesky' && blueskySsrEnabled()) {
    const bsky = await import('../server/lib/bluesky-public.js')
    if (!bsky.validActor(route.actor)) {
      setResponseStatus(event, 404)
      return { kind: 'not-found', shell, handle: '' }
    }
    try {
      const page = await bsky.fetchBlueskyProfilePage(route.actor, { tab, cursor: maxId })
      if (page.kind === 'hidden') return { kind: 'hidden', shell, handle: '' }
      return { ...page, tab, older: maxId !== undefined, shell, handle } as HandlePageData
    } catch (err) {
      if (bsky.isRateLimited(err)) return { kind: 'deferred', appview: bsky.publicAppView(), shell, handle: '' }
      return { ...pageError('/@:handle', 'the AppView', err, bsky.isGone(err)), shell, handle } as HandlePageData
    }
  }
  if ('badHost' in resolution) {
    setResponseStatus(event, 404)
    return { kind: 'error', message: 'Not a server name.', shell, handle } as HandlePageData
  }
  if (!resolution.instance) return { kind: 'auth-required', shell, handle } as HandlePageData
  let found = false
  try {
    // The path's server is asked by the name it was reached at.
    const acct = resolution.source === 'path'
      ? `${handle.slice(0, handle.lastIndexOf('@'))}@${resolution.instance}` : handle
    const account = await fetchAccountByHandle(acct, { instance: resolution.instance })
    found = true
    const { instance } = resolution
    // Both at once. A failure is no pins, also when the list fails first.
    const pins = tab === 'posts' && maxId === undefined
      ? fetchPinnedStatuses(account.id, { instance }).catch(() => null) : null
    const rawStatuses = await fetchAccountStatuses(account.id, { instance, tab, maxId })
    const rawPinned = pins ? (await pinsInTime(pins)).filter(isWholePost) : []
    // The fetcher never runs on the client; the dynamic import keeps the
    // jsdom-backed sanitizer out of the client bundle.
    const { sanitizeAccount, sanitizeStatus } = await import('../server/lib/sanitize.js')
    const pinned = rawPinned.map((s) => sanitizeStatus(s))
    const statuses = rawStatuses.filter((s) => !pinned.some((p) => p.id === s.id)).map(sanitizeStatus)
    // The first cursor goes to the client with the page: the profile store
    // asks for the next page by it. Mastodon pages a profile by status id.
    const nextCursor = rawStatuses.length > 0 ? rawStatuses[rawStatuses.length - 1]!.id : null
    return {
      kind: 'ok', account: sanitizeAccount(account), statuses, pinned, nextCursor, tab, older: maxId !== undefined, shell, handle,
    } as HandlePageData
  } catch (err) {
    // Nothing from the refusing server reaches the page: the browser starts
    // from the same loading shell either way.
    if (isRefusal(err)) return { kind: 'refused', host: resolution.instance, shell, handle }
    return { ...pageError('/@:handle', resolution.instance, err, !found && isMissing(err)), shell, handle } as HandlePageData
  }
})

@customElement('page-handle')
export class HandlePage extends LitroPage {
  static override styles = [pageReset, css`
    article { padding: 1rem; color: var(--fg-muted); }
    .refused a { color: var(--accent); overflow-wrap: anywhere; }
  `]

  // On /@me: the signed-in user and the tab from the address bar. The server
  // knows neither, so both are read after the first update; the first render
  // is the placeholder the server sent.
  @state() private me: { userKey: string; tab: Tab } | null = null
  // A Bluesky profile, rendered on the client (phase 2b; README, "Bluesky
  // views"): the actor to look up and the segment the links keep. Set
  // after the first render, which matches the server's.
  @state() private bluesky: { actor: string; link: string; tab: Tab } | null = null
  // A deferred page's data, read by the browser (#187). Set after the
  // first render, which is the loading shell the server sent.
  @state() private fallback: HandlePageData | null = null
  // A refused page, after the first render: a signed-in Mastodon reader
  // reads the profile through their own server (`home`); anyone else gets
  // the message (`out`).
  @state() private refused: 'home' | 'out' | null = null

  protected override firstUpdated() {
    const data = this.serverData as HandlePageData | null
    // Opened by DID: show the handle form in the address bar (spec 8.4).
    if (data?.kind === 'ok' && data.account.bluesky) replaceDidRoute(window, data.handle, data.account)
    if (rendersBluesky(activeClient.value)) {
      const tab = parseTab(new URLSearchParams(window.location.search).get('tab'))
      const key = activeUserKey.value
      if (data?.handle === 'me' && key) {
        this.bluesky = { actor: didOfUserKey(key), link: 'me', tab }
        return
      }
      // A hidden profile's data has no handle: read the address.
      const actor = blueskyActor(data?.handle || routeSegment(window.location.pathname))
      if (actor) {
        this.bluesky = { actor, link: '', tab }
        return
      }
    }
    if (data?.kind === 'deferred') {
      void this.loadFallback(data)
      return
    }
    if (data?.kind === 'refused') {
      this.refused = activeClient.value?.capabilities.network === 'mastodon' ? 'home' : 'out'
      return
    }
    if (data?.handle !== 'me') return
    const userKey = activeUserKey.value
    if (!userKey) return
    this.me = { userKey, tab: parseTab(new URLSearchParams(window.location.search).get('tab')) }
  }

  // Signed out, or a Mastodon account: read the page from the public
  // AppView, through the same guard as the server (README, "Bluesky SSR:
  // rate limits").
  private async loadFallback(data: Extract<HandlePageData, { kind: 'deferred' }>) {
    const handle = routeSegment(window.location.pathname)
    const actor = blueskyActor(handle)
    if (!actor) return
    // A late answer is dropped once the reader has left this page.
    const key = routeKey(window)
    const query = new URLSearchParams(window.location.search)
    const tab = parseTab(query.get('tab'))
    let next: HandlePageData
    let page: SignedOutProfile | null = null
    try {
      const { publicProfilePage } = await import('../components/_bluesky-public.js')
      page = await publicProfilePage(data.appview, actor, { tab, cursor: query.get('max_id') ?? undefined })
      next = page.kind === 'hidden'
        ? { kind: 'hidden', shell: data.shell, handle: '' }
        : { ...page, tab, older: query.has('max_id'), shell: data.shell, handle }
    } catch (err) {
      // The segment is the address the reader typed: the message keeps it.
      next = { kind: 'error', message: String(err), shell: data.shell, handle }
    }
    if (!stillOn(this, window, key)) return
    this.fallback = next
    if (page?.kind === 'ok') replaceDidRoute(window, handle, page.account)
  }

  // A revisit paints from the last copy at once. The fresh page data that
  // follows updates the posts' counts and edits through the status cache;
  // the list itself stays as it is until the next visit (`enterWithCache`).
  override onBeforeEnter(location: LitroLocation) {
    return enterWithCache(this, location, () => super.onBeforeEnter(location))
  }

  override render() {
    const data = (this.fallback ?? this.serverData ?? { kind: 'auth-required', shell: { instance: null }, handle: '' }) as HandlePageData
    const inst = data.shell.instance ?? ''
    if (this.bluesky) {
      const { actor, link, tab } = this.bluesky
      return html`
        <caribou-app-shell instance=${inst}>
          <caribou-profile handle=${actor} link-handle=${link} tab=${tab}></caribou-profile>
        </caribou-app-shell>
      `
    }
    if (data.kind === 'auth-required' && this.me) {
      // No `initial`: the profile looks the account up through the signed-in
      // client, which holds the token the server never sees.
      return html`
        <caribou-app-shell instance=${inst}>
          <caribou-profile handle=${this.me.userKey} link-handle="me" tab=${this.me.tab}></caribou-profile>
        </caribou-app-shell>
      `
    }
    if (data.kind === 'auth-required') {
      const label = data.handle === 'me'
        ? 'Your profile shows posts from your signed-in account. It requires a Mastodon access token, which Caribou keeps on your device.'
        : 'Profiles by bare handle (@user without @host) need to know which instance to query.'
      return html`
        <caribou-app-shell instance=${inst}>
          <caribou-auth-required label=${label}></caribou-auth-required>
        </caribou-app-shell>
      `
    }
    if (data.kind === 'refused' && this.refused === 'home') {
      // No `initial` and no `instance`: the profile looks the account up
      // through the reader's client, as on /@me, and pages it by that
      // server's ids. A bare name is looked up as `name@<host>`, never bare:
      // the reader's server may have its own account by that name. The
      // links keep the address the reader opened.
      const tab = parseTab(new URLSearchParams(window.location.search).get('tab'))
      const lookup = data.handle.includes('@') ? data.handle : `${data.handle}@${data.host}`
      return html`
        <caribou-app-shell instance=${inst}>
          <caribou-profile handle=${lookup} link-handle=${data.handle} tab=${tab}></caribou-profile>
        </caribou-app-shell>
      `
    }
    if (data.kind === 'refused') {
      // One live region, the same node from "Loading…" to the message: only
      // its text changes, so a screen reader announces it.
      const name = data.handle.replace(/^@/, '').split('@')[0] ?? ''
      const message = this.refused === 'out'
        ? html`<span>${data.host} does not allow Caribou to show this profile.
            Sign in with a Mastodon account to see it through your own server, or
            <a href=${`https://${data.host}/@${encodeURIComponent(name)}`} rel="noopener noreferrer">open @${data.handle} on ${data.host}</a>.</span>`
        : 'Loading…'
      return html`
        <caribou-app-shell instance=${inst}>
          <article class="refused" role="status" aria-busy=${this.refused === 'out' ? 'false' : 'true'}>${message}</article>
        </caribou-app-shell>
      `
    }
    if (data.kind === 'error') {
      return html`
        <caribou-app-shell instance=${inst}>
          <article role="alert">
            Couldn't load profile @${data.handle}.
          </article>
        </caribou-app-shell>
      `
    }
    if (data.kind === 'hidden') {
      return html`
        <caribou-app-shell instance=${inst}>
          <article role="status">${NO_UNAUTHENTICATED_NOTE}</article>
        </caribou-app-shell>
      `
    }
    if (data.kind === 'deferred') {
      return html`
        <caribou-app-shell instance=${inst}>
          <article role="status" aria-busy="true">Loading…</article>
        </caribou-app-shell>
      `
    }
    if (data.kind === 'not-found') {
      return html`
        <caribou-app-shell instance=${inst}>
          <article role="alert">There is no Bluesky account by that name.</article>
        </caribou-app-shell>
      `
    }
    // A Bluesky profile has no instance: its ids are the same everywhere.
    return html`
      <caribou-app-shell instance=${inst}>
        <caribou-profile handle=${data.handle} tab=${data.tab} instance=${data.account.bluesky ? '' : inst} .initial=${data}></caribou-profile>
      </caribou-app-shell>
    `
  }
}

export default HandlePage
