import { html, css } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { activeClient, activeUser, ownerGeneration } from '@beatzball/caribou-state'
import type { Status } from '@beatzball/caribou-mastodon-client'
import { LitroPage, pageReset, type LitroLocation } from '@beatzball/litro/runtime'
import { definePageData } from '@beatzball/litro'
import { getQuery, getRouterParams, setResponseStatus } from 'h3'
import { getInstance } from '../../server/lib/instance-cookie.js'
import {
  fetchStatus, fetchThreadContext,
} from '../../server/lib/mastodon-public.js'
import { getStorage } from '../../server/lib/storage.js'
import { pageError } from '../../server/lib/page-error.js'
import { normalizeHost } from '../../server/lib/upstream-fetch.js'
import { blueskySsrEnabled } from '../../server/lib/bluesky-flag.js'
import type { ThreadPageData, ShellInfo } from '../../server/lib/page-data-types.js'
import '../../components/caribou-app-shell.js'
import '../../components/caribou-auth-required.js'
import '../../components/caribou-thread.js'
import { enterWithCache } from '../../components/_page-cache.js'
import {
  blueskyActor, blueskyPostUri, postRouteOf, decodeSegment, rendersBluesky, replaceDidRoute, routeKey, routePostId, routeSegment, stillOn,
} from '../../components/_bluesky-route.js'
import { handleParts, isAuthor, originParam, postIdOn } from '../../components/_post-route.js'
import { noScriptText } from '../../components/_shared-styles.js'
import { readerClientFor } from '../../components/_shell.js'
import { asksNoUnauthenticated } from '../../components/_bluesky-moderation.js'

// `not-found`: a Bluesky route whose DID, handle or record key is not well
// formed; nothing was fetched (README, "Bluesky SSR"). `deferred`: the
// public AppView rate limited the server (#187); the page is the loading
// shell and the browser reads `appview` itself. It keeps no handle or id.
export type StatusPageData = (ThreadPageData | { kind: 'not-found' } | { kind: 'deferred'; appview: string }) & {
  shell: ShellInfo
  /** The post's id on `shell.instance`. */
  statusId: string
  handle: string
  /** The post's id on the handle's server, from the address (`originParam`). */
  origin?: string | null
  /**
   * The cookie's server could not give the post, and the copy here is the
   * public one of the author's server. The reader's own copy is there, under
   * this id, if their token can read it.
   */
  own?: { instance: string; statusId: string }
}

export const pageData = definePageData<StatusPageData>(async (event) => {
  const params = getRouterParams(event) as { handle?: string; statusId?: string }
  // Decoded as the client decodes it (`routeSegment`), so both sides read one route.
  const handle = decodeSegment(String(params.handle ?? ''))
  // `statusId` is decoded from the URL path; the matcher's regex captures
  // the raw segment (which may be `encodeURIComponent`-encoded for ids
  // that contain `/`, `:`, etc. from non-Mastodon ActivityPub bridges).
  const statusId = decodeSegment(String(params.statusId ?? ''))

  // Whose id is in the path? The server's whose list the link came from,
  // which the address does not name: the reader's own server first, then the
  // author's, by the rules in the README, "Post addresses".
  const cookieHost = await getInstance(event, { storage: getStorage() })
  const shell: ShellInfo = cookieHost ? { instance: cookieHost, source: 'cookie' } : { instance: null }
  // A Bluesky post (spec 8.4 rule 5), unless the kill switch is off. It
  // needs no instance: the public AppView answers for every post.
  const route = postRouteOf(handle, statusId)
  // The switch is read before the import: with it off, no SDK load.
  if (route.network === 'bluesky' && blueskySsrEnabled()) {
    const bsky = await import('../../server/lib/bluesky-public.js')
    if (!bsky.validActor(route.actor) || !bsky.validRecordKey(route.rkey)) {
      setResponseStatus(event, 404)
      return { kind: 'not-found', shell, statusId: '', handle: '' }
    }
    try {
      const thread = await bsky.fetchBlueskyThread(route.actor, route.rkey)
      // A hidden author's thread keeps no handle (spec 8.3): the client
      // reads the address instead.
      const shown = bsky.asksHidden(thread.focused.account) ? '' : handle
      return { kind: 'ok', ...thread, shell, statusId, handle: shown }
    } catch (err) {
      if (bsky.isRateLimited(err)) return { kind: 'deferred', appview: bsky.publicAppView(), shell, statusId: '', handle: '' }
      return { ...pageError('/@:handle/:statusId', 'the AppView', err), shell, statusId, handle } as StatusPageData
    }
  }
  const named = handleParts(handle)
  // Not in a bare handle; null for a name that cannot be a public server.
  const handleHost = handle.replace(/^@/, '').includes('@') ? normalizeHost(named.host) : undefined
  if (!cookieHost && handleHost === null) {
    setResponseStatus(event, 404)
    return { kind: 'error', message: 'Not a server name.', shell, statusId, handle } as StatusPageData
  }
  if (!cookieHost && !handleHost) {
    return { kind: 'auth-required', shell, statusId, handle } as StatusPageData
  }
  const address = { handle, statusId, origin: originParam(getQuery(event).origin) }
  const servers: ShellInfo[] = cookieHost ? [shell] : []
  if (handleHost && handleHost !== cookieHost?.toLowerCase()) servers.push({ instance: handleHost, source: 'path' })
  let failed: { server: string; err: unknown } | null = null
  // The cookie's server when it did not give the post. It may give it to the
  // reader's token.
  let own: StatusPageData['own']
  for (const from of servers) {
    const server = from.instance!
    const id = postIdOn(server, address)
    const [focusedR, contextR] = await Promise.allSettled([
      fetchStatus(id, { instance: server }),
      fetchThreadContext(id, { instance: server }),
    ])
    if (focusedR.status === 'rejected') {
      failed = { server, err: focusedR.reason }
      if (from.source === 'cookie') own = { instance: server, statusId: id }
      continue
    }
    // Any server can be asked here, so its answer can have any shape.
    const author = (focusedR.value as { account?: { acct?: unknown } } | null)?.account?.acct
    if (typeof author !== 'string' || !isAuthor(handle, author, server)) {
      failed = { server, err: new Error('the id names a post by another account') }
      continue
    }
    // The page says so, or the browser reads it with the reader's token.
    if (contextR.status === 'rejected') pageError('/@:handle/:statusId (context)', server, contextR.reason)
    const ancestors = contextR.status === 'fulfilled' ? contextR.value.ancestors : []
    const descendants = contextR.status === 'fulfilled' ? contextR.value.descendants : []
    // The server renders every card of the thread, so every status is cleaned
    // here. The fetcher never runs on the client; the dynamic import keeps the
    // jsdom-backed sanitizer out of the client bundle.
    const { sanitizeStatus } = await import('../../server/lib/sanitize.js')
    return {
      kind: 'ok',
      focused: sanitizeStatus(focusedR.value),
      ancestors: ancestors.map(sanitizeStatus),
      descendants: descendants.map(sanitizeStatus),
      ...(contextR.status === 'rejected' ? { contextFailed: true } : {}),
      ...(own ? { own } : {}),
      shell: from, statusId: id, handle,
    } as StatusPageData
  }
  // The browser asks the first server again, if the reader's token is for it.
  const first = servers[0]!
  return {
    ...pageError('/@:handle/:statusId', failed!.server, failed!.err),
    shell: first, statusId: postIdOn(first.instance!, address), handle, origin: address.origin,
  } as StatusPageData
})

@customElement('page-handle-statusid')
export class HandleStatusPage extends LitroPage {
  static override styles = [pageReset, noScriptText, css`
    article { padding: 1rem; color: var(--fg-muted); overflow-wrap: anywhere; }
    a { color: var(--accent); }
  `]

  // A Bluesky thread, rendered on the client (phase 2b; README, "Bluesky
  // views"): the focused post's AT URI. Set after the first render.
  @state() private blueskyUri: string | null = null
  // A deferred page's thread, read by the browser (#187). Set after the
  // first render, which is the loading shell the server sent.
  @state() private fallback: StatusPageData | null = null
  // A handle route, signed in, while the DID lookup runs (#271): the page
  // shows the loading shell, never the server's error or auth message.
  @state() private resolving = false
  // A Mastodon post the server could not read, after the first render: a
  // reader whose account is on that server reads it with their own token
  // (`own`); anyone else gets the message (`out`). See README, "A post the
  // server cannot read".
  @state() private unread: 'own' | 'out' | null = null
  // The reader's own copy of a post the server read from the author's server.
  @state() private ownCopy: Extract<StatusPageData, { kind: 'ok' }> | null = null

  protected override firstUpdated() {
    const data = this.serverData as StatusPageData | null
    // Opened by DID: show the handle form in the address bar (spec 8.4).
    if (data?.kind === 'ok' && data.focused.bluesky) {
      replaceDidRoute(window, data.handle, data.focused.account, `/${encodeURIComponent(data.statusId)}`)
    }
    const actor = blueskyActor(data?.handle || routeSegment(window.location.pathname))
    // A deferred page's data has no id: read the address.
    const statusId = data?.statusId || routePostId(window.location.pathname)
    const client = activeClient.value
    if (actor && statusId && client && rendersBluesky(client)) {
      // The thread's id is the DID form (README, "Bluesky views", #271):
      // the server thread's, else the route's DID, else a lookup.
      const known = data?.kind === 'ok' && data.focused.bluesky ? data.focused.id : null
      if (known) this.blueskyUri = known
      else if (actor.startsWith('did:')) this.blueskyUri = blueskyPostUri(actor, statusId)
      else {
        this.resolving = true
        void this.resolveThread(client, actor, statusId, data?.shell ?? { instance: null })
      }
      return
    }
    if (data?.kind === 'ok' || data?.kind === 'error') {
      const canRead = readerClientFor(data.shell.instance ?? '') !== null
      if (data.kind === 'error' && canRead) this.unread = 'own'
      // With no cookie, the server did not know the reader's server: the id
      // in the path may be its id.
      const server = activeUser.value?.server
      const own = data.kind === 'ok' && data.own
        || (!canRead && server && data.shell.source === 'path'
          ? { instance: server, statusId: routePostId(window.location.pathname) } : null)
      if (own && readerClientFor(own.instance)) void this.loadOwn(data, own)
      else if (data.kind === 'error' && !canRead) this.unread = 'out'
    }
    if (actor && statusId && data?.kind === 'deferred') void this.loadFallback(data, actor, statusId)
  }

  // A handle route, signed in: the reader's own client looks the DID up
  // before the thread renders, so nothing keys or fetches by a handle URI
  // (the AppView answers getPosts with a 500 for one).
  private async resolveThread(client: NonNullable<typeof activeClient.value>, handle: string, rkey: string, shell: ShellInfo) {
    const key = routeKey(window)
    let did: string | null = null
    try {
      did = (await client.lookupAccount(handle)).bluesky?.did ?? null
    } catch {
      did = null
    }
    // A late answer is dropped once the reader has left this page or the
    // Bluesky account is gone.
    if (!stillOn(this, window, key)) return
    this.resolving = false
    if (!rendersBluesky(activeClient.value)) return
    if (did) this.blueskyUri = blueskyPostUri(did, rkey)
    else this.fallback = { kind: 'error', message: '', shell, statusId: rkey, handle }
  }

  // The public copy, or "Loading…" when there is none, stays on screen until
  // the reader's own is here. If their server has none for them, the public
  // copy stays, and "Loading…" becomes the message.
  private async loadOwn({ kind, handle }: StatusPageData, { instance, statusId }: NonNullable<StatusPageData['own']>) {
    const client = readerClientFor(instance)!
    const key = routeKey(window)
    const generation = ownerGeneration()
    const [post, context] = await Promise.allSettled([client.fetchStatus(statusId), client.fetchThread(statusId)])
    // A late answer is dropped once the reader has left this page or account.
    if (!stillOn(this, window, key) || generation !== ownerGeneration()) return
    if (post.status === 'rejected' || !isAuthor(handle, post.value.account.acct, instance)) {
      if (kind === 'error') this.unread = 'out'
      return
    }
    const replies: { ancestors: Status[]; descendants: Status[]; contextFailed?: boolean } =
      context.status === 'fulfilled' ? context.value : { ancestors: [], descendants: [], contextFailed: true }
    this.ownCopy = { kind: 'ok', focused: post.value, ...replies, shell: { instance, source: 'cookie' }, statusId, handle }
  }

  // The post cannot be shown. The author's own server may still show it: the
  // link is made of the handle and digits, never of an address in the query.
  private renderMissing(data: StatusPageData) {
    const { name, host } = handleParts(data.handle)
    if (!host) return html`<span>Couldn't load status ${data.statusId}.</span>`
    const profile = `https://${host}/@${encodeURIComponent(name)}`
    return html`<span>Caribou could not read this post from ${host}.
      <a href=${data.origin ? `${profile}/${data.origin}` : profile} rel="noopener noreferrer">${data.origin
        ? `Open it on ${host}` : `See @${name} on ${host}`}</a></span>`
  }

  // Signed out, or a Mastodon account: read the thread from the public
  // AppView, through the same guard as the server (README, "Bluesky SSR:
  // rate limits").
  private async loadFallback(data: Extract<StatusPageData, { kind: 'deferred' }>, actor: string, rkey: string) {
    const handle = routeSegment(window.location.pathname)
    // A late answer is dropped once the reader has left this page.
    const key = routeKey(window)
    let next: StatusPageData
    try {
      const { publicThread } = await import('../../components/_bluesky-public.js')
      const thread = await publicThread(data.appview, actor, rkey)
      const shown = asksNoUnauthenticated(thread.focused.account) ? '' : handle
      next = { kind: 'ok', ...thread, shell: data.shell, statusId: rkey, handle: shown }
    } catch (err) {
      // The id is from the address the reader typed: the message keeps it.
      next = { kind: 'error', message: String(err), shell: data.shell, statusId: rkey, handle }
    }
    if (!stillOn(this, window, key)) return
    this.fallback = next
    if (next.kind === 'ok') replaceDidRoute(window, next.handle, next.focused.account, `/${encodeURIComponent(rkey)}`)
  }

  // A revisit paints from the last copy at once. The fresh thread that
  // follows updates the posts in place and adds new replies at the end
  // (`enterWithCache`, `ThreadStore.offer`).
  override onBeforeEnter(location: LitroLocation) {
    return enterWithCache(this, location, () => super.onBeforeEnter(location), {
      onFresh: (fresh) => { this.serverData = fresh },
    })
  }

  override render() {
    const data = (this.fallback ?? this.serverData ?? {
      kind: 'auth-required', shell: { instance: null }, statusId: '', handle: '',
    }) as StatusPageData
    const inst = data.shell.instance ?? ''
    if (this.blueskyUri) {
      return html`
        <caribou-app-shell instance=${inst}>
          <caribou-thread statusid=${this.blueskyUri}></caribou-thread>
        </caribou-app-shell>
      `
    }
    // Its own template, so the thread is a new element: the ids, and so the
    // store and every card, are another server's.
    if (this.ownCopy) {
      return html`
        <caribou-app-shell instance=${this.ownCopy.shell.instance ?? ''}>
          <caribou-thread statusid=${this.ownCopy.statusId} .initial=${this.ownCopy}></caribou-thread>
        </caribou-app-shell>
      `
    }
    if (this.resolving || data.kind === 'deferred') {
      return html`
        <caribou-app-shell instance=${inst}>
          <article role="status" aria-busy="true">Loading…</article>
        </caribou-app-shell>
      `
    }
    if (data.kind === 'auth-required') {
      return html`
        <caribou-app-shell instance=${inst}>
          <caribou-auth-required
            label="Threads by bare handle need to know which instance to query."
          ></caribou-auth-required>
        </caribou-app-shell>
      `
    }
    // The AppView's errors are final: no reader's Mastodon server has the post.
    if (data.kind === 'error' && postRouteOf(data.handle, data.statusId).network === 'mastodon' && this.unread !== 'out') {
      // No `initial`: the thread loads through the reader's client, which
      // holds the token the server never sees. Until the browser knows the
      // reader, "Loading…": the post may well be theirs to read.
      return html`
        <caribou-app-shell instance=${inst}>
          ${this.unread === 'own'
            ? html`<caribou-thread statusid=${data.statusId} author=${data.handle}></caribou-thread>`
            : html`<article class="needs-script" role="status" aria-busy="true">Loading…</article>
              <article class="no-script">${this.renderMissing(data)}</article>`}
        </caribou-app-shell>
      `
    }
    if (data.kind === 'error') {
      return html`
        <caribou-app-shell instance=${inst}>
          <article role="alert">${this.renderMissing(data)}</article>
        </caribou-app-shell>
      `
    }
    if (data.kind === 'not-found') {
      return html`
        <caribou-app-shell instance=${inst}>
          <article role="alert">There is no Bluesky post at this address.</article>
        </caribou-app-shell>
      `
    }
    // A Bluesky thread is keyed by the focused post's AT URI.
    const id = data.focused.bluesky ? data.focused.id : data.statusId
    return html`
      <caribou-app-shell instance=${inst}>
        <caribou-thread statusid=${id} .initial=${data}></caribou-thread>
      </caribou-app-shell>
    `
  }
}

export default HandleStatusPage
