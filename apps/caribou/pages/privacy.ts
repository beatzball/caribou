import { html, css } from 'lit'
import { customElement } from 'lit/decorators.js'
import { LitroPage, pageReset } from '@beatzball/litro/runtime'
import { definePageData } from '@beatzball/litro'
import { resolveInstanceForRoute } from '../server/lib/resolve-instance.js'
import { shellInfo } from '../server/lib/shell-info.js'
import { getStorage } from '../server/lib/storage.js'
import type { ShellInfo } from '../server/lib/page-data-types.js'
import '../components/caribou-app-shell.js'

export interface PrivacyData { shell: ShellInfo }

export const pageData = definePageData<PrivacyData>(async (event) => {
  const resolution = await resolveInstanceForRoute(event, {}, { storage: getStorage() })
  return { shell: shellInfo(resolution) }
})

@customElement('page-privacy')
export class PrivacyPage extends LitroPage {
  static override styles = [pageReset, css`
    article { color: var(--fg-1); padding: 1rem; max-width: 640px; }
    h1 { font-size: 1.5rem; line-height: 2rem; font-weight: 600; margin-bottom: 1rem; }
  `]

  override render() {
    const data = (this.serverData ?? { shell: { instance: null } }) as PrivacyData
    const inst = data.shell.instance ?? ''
    return html`
      <caribou-app-shell instance=${inst}>
        <article>
          <h1>Privacy</h1>
          <p>
            Privacy policy coming soon. Caribou does not collect analytics or
            telemetry. Your Mastodon instance sees your activity; Caribou's
            server proxies unauthenticated public reads (timelines, profiles,
            threads) on your behalf and stores a hostname-only
            <code>caribou.instance</code> cookie when you sign in so bare-URL
            profile views know which instance to query. Your access token and
            post content stay on your device. A private note about a person
            is saved with your account on your own Mastodon server, and the
            people who run that server can read it. Bluesky has no private
            notes, so a note there stays in this browser until you sign out
            here. The person does not see it. The token passes through
            Caribou's server only when you sign in and when you choose “Sign
            out on all devices”; the server does not keep it.
          </p>
        </article>
      </caribou-app-shell>
    `
  }
}

export default PrivacyPage
