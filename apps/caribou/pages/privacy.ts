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
    article { color: var(--fg-1); padding: 1rem; max-width: 640px; line-height: 1.6; overflow-wrap: anywhere; }
    h1, h2 { color: var(--fg-0); font-weight: 600; }
    h1 { font-size: 1.5rem; line-height: 2rem; margin-bottom: 1rem; }
    h2 { font-size: 1.125rem; line-height: 1.5rem; margin: 2rem 0 0.5rem; }
    p, ul { margin: 0 0 0.75rem; }
    ul { padding-inline-start: 1.25rem; list-style: disc; }
    li { margin-block-end: 0.375rem; }
    a { color: var(--accent); text-decoration-line: underline; }
  `]

  override render() {
    const data = (this.serverData ?? { shell: { instance: null } }) as PrivacyData
    const inst = data.shell.instance ?? ''
    return html`
      <caribou-app-shell instance=${inst}>
        <article>
          <h1>Privacy</h1>
          <p>Last changed: December 26, 2026.</p>
          <p>
            Caribou is a web app to read and write on Mastodon and Bluesky. It
            has no ads, and it does not sell or share data about you. It does
            not count visits or follow what you read.
          </p>

          <h2>What stays in your browser</h2>
          <ul>
            <li>Your sign-in keys. Caribou never sees your password.</li>
            <li>Your drafts, and your settings such as colors and text size.</li>
            <li>Your private notes about people on Bluesky.</li>
          </ul>
          <p>
            “Sign out” removes that account's keys, drafts, notes and settings
            from this browser. The colors, text size and motion you chose for
            this browser stay, with a short mark that says a sign-out happened.
            You can remove everything if you clear the site data in your
            browser.
          </p>

          <h2>What Caribou's server does</h2>
          <ul>
            <li>
              It fetches public pages for you, such as a profile or a thread,
              and keeps a copy for a short time so that they load fast.
            </li>
            <li>
              It helps you sign in. It looks up the name that you type. For
              Mastodon, your key passes through the server at that moment and
              when you choose “Sign out on all devices”. The server does not
              keep it.
            </li>
            <li>
              It keeps a list of the Mastodon servers that people signed in
              from, not of the people.
            </li>
            <li>
              Like every website, it receives your IP address (the number of
              your internet connection). It uses the address to stop too many
              sign-in tries.
            </li>
            <li>
              When something fails, its log can hold the address of the public
              page that it tried to fetch. The company that hosts the server
              can keep technical logs of its own.
            </li>
          </ul>

          <h2>Cookies</h2>
          <p>Caribou has two cookies. Both are only for sign-in and for showing pages.</p>
          <ul>
            <li>
              <code>caribou.instance</code> holds the name of your Mastodon
              server, so that pages load from the right place. It stays for up
              to one year, also after you sign out.
            </li>
            <li>
              <code>caribou.signin</code> protects a Mastodon sign-in while it
              is open. It stays for up to 10 minutes.
            </li>
          </ul>

          <h2>What other services see</h2>
          <ul>
            <li>
              When you are signed in, your browser talks to your Mastodon
              server or to Bluesky. They see what you read, post and like
              there, and their own privacy rules apply.
            </li>
            <li>
              Pictures, videos and GIFs come from the servers that hold them.
              Those servers see your IP address.
            </li>
            <li>
              A private note about a person on Mastodon is saved with your
              account on your Mastodon server. The people who run that server
              can read it. The person does not see it.
            </li>
          </ul>

          <h2>Changes and questions</h2>
          <p>
            If Caribou starts to count visits, or changes anything else here,
            this page will say so first. You can
            <a href="https://github.com/beatzball/caribou/issues">ask a question on GitHub</a>.
            Everyone can read what you write there, so leave out private details.
          </p>
        </article>
      </caribou-app-shell>
    `
  }
}

export default PrivacyPage
