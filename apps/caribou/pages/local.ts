import { readingHeading } from '../components/_shared-styles.js'
import { html, css, type PropertyValues } from 'lit'
import { customElement } from 'lit/decorators.js'
import { LitroPage, pageReset, type LitroLocation } from '@beatzball/litro/runtime'
import { definePageData } from '@beatzball/litro'
import { getQuery } from 'nitro/h3'
import { resolveInstanceForRoute } from '../server/lib/resolve-instance.js'
import { shellInfo } from '../server/lib/shell-info.js'
import { fetchPublicTimeline } from '../server/lib/mastodon-public.js'
import { getStorage } from '../server/lib/storage.js'
import { feedRefusal, pageError } from '../server/lib/page-error.js'
import type { TimelinePageData, ShellInfo } from '../server/lib/page-data-types.js'
import '../components/caribou-app-shell.js'
import '../components/caribou-timeline.js'
import '../components/caribou-auth-required.js'
import { RefusedFeed, refusedFeedNotice, refusedFeedStyles } from '../components/_refused-feed.js'
import { enterWithCache } from '../components/_page-cache.js'
import { settleSplash } from '../components/_splash.js'

export type LocalPageData = TimelinePageData & { shell: ShellInfo }

export const pageData = definePageData<LocalPageData>(async (event) => {
  const resolution = await resolveInstanceForRoute(event, {}, { storage: getStorage() })
  const shell: ShellInfo = shellInfo(resolution)
  if (!resolution.instance) return { kind: 'auth-required', shell }
  const query = getQuery(event)
  const maxId = typeof query.max_id === 'string' ? query.max_id : undefined
  try {
    const raw = await fetchPublicTimeline({
      instance: resolution.instance, kind: 'local', maxId,
    })
    // Pre-sanitize at the SSR boundary so the JS-disabled user sees clean
    // markup; the server render cannot run DOMPurify itself (it has no
    // window). Dynamic import keeps the jsdom-backed sanitizer out of the
    // client bundle — the fetcher never runs on the client.
    const { sanitizeStatus } = await import('../server/lib/sanitize.js')
    const statuses = raw.map((s) => sanitizeStatus(s))
    // Mastodon pages a public timeline by status id: the next page starts
    // below the last post. The client keeps the cursor as it is.
    const nextCursor = statuses.length > 0 ? statuses[statuses.length - 1]!.id : null
    return { kind: 'ok', statuses, nextCursor, shell }
  } catch (err) {
    const refusal = feedRefusal('/local', resolution.instance, err)
    if (refusal) return { ...refusal, shell }
    return { ...pageError('/local', resolution.instance, err), shell }
  }
})

@customElement('page-local')
export class LocalPage extends LitroPage {
  static override styles = [pageReset, readingHeading, refusedFeedStyles, css`
    article { padding: var(--space-4); color: var(--fg-muted); }
    a, litro-link { color: var(--accent); text-decoration-line: underline; }
  `]

  private refused = new RefusedFeed(this)

  // A revisit paints from the last copy at once, and the fresh page data
  // that follows only fills the new-posts banner (`enterWithCache`).
  override onBeforeEnter(location: LitroLocation) {
    return enterWithCache(this, location, () => super.onBeforeEnter(location), {
      onFresh: (fresh) => { this.serverData = fresh },
    })
  }

  // With no timeline (a placeholder or an error) the page has all it will
  // show: the loading screen of a forward from `/` goes. The timeline
  // removes it otherwise.
  protected override updated(changed: PropertyValues<this>) {
    super.updated(changed)
    const data = this.serverData as LocalPageData | undefined
    // A refused feed: the reader's own timeline may still come. The page is
    // done only when no account can read the feed.
    if (data?.kind === 'refused' ? this.refused.reader === null : data?.kind !== 'ok') settleSplash('/local')
  }

  override render() {
    const data = (this.serverData ?? { kind: 'auth-required', shell: { instance: null } }) as LocalPageData
    const inst = data.shell.instance ?? ''
    if (data.kind === 'auth-required') {
      return html`
        <caribou-app-shell instance=${inst}>
          <caribou-auth-required
            label="/local needs to know which instance to query. Sign in once and Caribou will remember."
          ></caribou-auth-required>
        </caribou-app-shell>
      `
    }
    if (data.kind === 'error') {
      // Retry is a plain link: the router does nothing for a link to the
      // address it is already on, and a full load asks the server again.
      return html`
        <caribou-app-shell instance=${inst}>
          <h1 class="reading-heading">Local</h1>
          <article role="alert">
            Couldn't load /local. <a href="/local">Retry</a>
          </article>
        </caribou-app-shell>
      `
    }
    if (data.kind === 'refused') {
      const reader = this.refused.reader
      return html`
        <caribou-app-shell instance=${reader ?? inst}>
          <h1 class="reading-heading">Local</h1>
          ${reader ? html`<caribou-timeline kind="local"></caribou-timeline>` : refusedFeedNotice(inst, reader, data.needsToken)}
        </caribou-app-shell>
      `
    }
    // `data` carries `statuses` and `nextCursor`. It changes only when a
    // revisit's fresh page data replaces the cached copy; the timeline then
    // puts the new posts in its banner.
    return html`
      <caribou-app-shell instance=${inst}>
        <h1 class="reading-heading">Local</h1>
        <caribou-timeline kind="local" .initial=${data}></caribou-timeline>
      </caribou-app-shell>
    `
  }
}

export default LocalPage
