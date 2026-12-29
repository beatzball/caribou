import { html, css } from 'lit'
import { customElement } from 'lit/decorators.js'
import { LitroPage, pageReset } from '@beatzball/litro/runtime'
import { definePageData } from '@beatzball/litro'
import { getRequestURL } from 'nitro/h3'
import { resolveInstanceForRoute } from '../server/lib/resolve-instance.js'
import { shellInfo } from '../server/lib/shell-info.js'
import { getStorage } from '../server/lib/storage.js'
import type { ShellInfo } from '../server/lib/page-data-types.js'
import { picture, pictureBox } from '../components/_picture.js'
import '../components/caribou-app-shell.js'
import '../components/caribou-picture.js'

// Every address that no other page has. `server/lib/page-status.ts` makes
// the answer a 404.
export interface NotFoundData { kind: 'not-found'; shell: ShellInfo; path: string }

export const pageData = definePageData<NotFoundData>(async (event) => {
  const resolution = await resolveInstanceForRoute(event, {}, { storage: getStorage() })
  return { kind: 'not-found', shell: shellInfo(resolution), path: getRequestURL(event).pathname }
})

@customElement('page-notfound')
export class NotFoundPage extends LitroPage {
  static override styles = [pageReset, pictureBox, css`
    article { color: var(--fg-1); padding: 1rem; overflow-wrap: anywhere; }
    h1 { font-size: 1.5rem; line-height: 2rem; font-weight: 600; margin-bottom: 1rem; }
    p { margin: 0 0 1rem; }
    a { color: var(--accent); display: inline-flex; align-items: center; min-height: 44px; }
  `]

  override render() {
    const data = this.serverData as NotFoundData | null
    return html`
      <caribou-app-shell instance=${data?.shell.instance ?? ''}>
        <article>
          ${picture('lost')}
          <h1>Page not found</h1>
          <p>Caribou has no page at <code>${data?.path ?? ''}</code>.</p>
          <a href="/">Go to Home</a>
        </article>
      </caribou-app-shell>
    `
  }
}

export default NotFoundPage
