import { css, html } from 'lit'
import { LitroPage, pageReset } from '@beatzball/litro/runtime'
import type { FollowsKind } from '@beatzball/caribou-mastodon-client'
import type { FollowsPageData } from '../server/lib/follows-page-data.js'
import './caribou-app-shell.js'
import './caribou-follow-list.js'

/** `/@<handle>/followers` and `/@<handle>/following`: one page, two routes. */
export abstract class FollowsPage extends LitroPage {
  static override styles = [pageReset, css`
    article { padding: 1rem; color: var(--fg-muted); }
  `]

  protected abstract readonly list: FollowsKind

  override render() {
    const data = this.serverData as FollowsPageData | null
    const inst = data?.shell.instance ?? ''
    return html`
      <caribou-app-shell instance=${inst}>
        ${data?.kind === 'list'
          ? html`<caribou-follow-list handle=${data.handle} kind=${this.list} instance=${inst} appview=${data.appview}></caribou-follow-list>`
          : html`<article role="alert">There is no account by that name.</article>`}
      </caribou-app-shell>
    `
  }
}
