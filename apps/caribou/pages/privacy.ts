import { html, css, nothing } from 'lit'
import { customElement } from 'lit/decorators.js'
import { LitroPage, pageReset } from '@beatzball/litro/runtime'
import { definePageData } from '@beatzball/litro'
import { resolveInstanceForRoute } from '../server/lib/resolve-instance.js'
import { shellInfo } from '../server/lib/shell-info.js'
import { getStorage } from '../server/lib/storage.js'
import type { ShellInfo } from '../server/lib/page-data-types.js'
import { visitTarget } from '../server/lib/visit-target.js'
import '../components/caribou-app-shell.js'
import '../components/caribou-visit-switch.js'

export interface PrivacyData {
  shell: ShellInfo
  /** Whether this deployment counts visits (`server/lib/visit-target.ts`). */
  counts: boolean
}

export const pageData = definePageData<PrivacyData>(async (event) => {
  const resolution = await resolveInstanceForRoute(event, {}, { storage: getStorage() })
  return { shell: shellInfo(resolution), counts: visitTarget() !== null }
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
    const data = (this.serverData ?? { shell: { instance: null }, counts: false }) as PrivacyData
    const inst = data.shell.instance ?? ''
    return html`
      <caribou-app-shell instance=${inst}>
        <article>
          <h1>Privacy</h1>
          <p>Last changed: December 26, 2026.</p>
          <p>
            Caribou is a web app to read and write on Mastodon and Bluesky. It
            has no ads, and it does not sell data about you. ${data.counts
              ? 'It counts visits, but it does not know who you are.'
              : 'It does not count visits.'}
            It does not keep a list of what you read. To do its work, it talks
            to other services. This page says which.
          </p>

          <h2>What stays in your browser</h2>
          <ul>
            <li>Your sign-in keys. Caribou never sees your password.</li>
            <li>Your drafts, and your settings such as colors and text size.</li>
            <li>Your private notes about people on Bluesky.</li>
            <li>Your place in Home, and the last notification that you saw.</li>
            ${data.counts ? html`<li>Your choice about visit counts.</li>` : nothing}
          </ul>
          <p>
            “Sign out” removes that account's keys, drafts, notes and settings
            from this browser. Some things stay: the colors, text size and
            motion you chose for this browser, a mark that a sign-out happened,
            and, for Bluesky, a short list of when and why sign-ins ended,
            without your name. If your browser fails to delete something, such as
            a picture in a draft, that can stay too. To remove everything, clear
            the data of this site in your browser.
          </p>
          <p>
            “Sign out” does not end the permission that your Mastodon server
            gave to Caribou. “Sign out on all devices” asks your server to end
            the sign-ins that this browser knows. To see and end all of them,
            open the list of authorized apps in your Mastodon settings.
          </p>

          <h2>What Caribou's server does</h2>
          <ul>
            <li>
              It fetches public pages for you, such as a profile or a thread,
              from Mastodon servers and Bluesky. It keeps a copy for a short
              time so that they load fast. Those services see which page
              Caribou asks for, but not that it is for you.
            </li>
            <li>
              It receives the address of each page that you open here. On the
              search page, that address has your search words in it.
            </li>
            <li>
              It helps you sign in. It looks up the name that you type, and for
              that it can ask the server in that name and the internet's name
              directory (DNS). It keeps the answer in memory for a while. An
              open Mastodon sign-in leaves a small file without your name,
              which goes away after the sign-in or in about an hour.
            </li>
            <li>
              For Mastodon, your key and your account name pass through the
              server when you sign in, and your key again when you choose “Sign
              out on all devices”. The server does not keep them.
            </li>
            <li>
              It keeps a list of the Mastodon servers that people started a
              sign-in with, and Caribou's own keys for those servers. It keeps
              no list of people.
            </li>
            <li>
              Like every website, it receives your IP address (the number of
              your internet connection). It holds the address in memory for a
              while, to stop too many requests, such as sign-ins and name lookups.
            </li>
            <li>
              When something fails, its log can hold the error and the name of
              the server that it asked. The company that hosts Caribou can keep
              technical logs of its own, with IP addresses and page addresses.
            </li>
          </ul>

          ${data.counts ? html`
          <h2>How Caribou counts visits</h2>
          <p>
            The people who run Caribou want to know how many people use it. So
            each page that you open is counted, on a counting server that they
            run themselves. No ad company gets the counts.
          </p>
          <ul>
            <li>
              What is counted: the kind of page, such as “profile” or “search”.
              Never whose profile, which post, or what you searched for.
            </li>
            <li>
              With it: the time, your country, region and city as your
              internet connection shows them (often not exact), your type of browser and device,
              and if you came from Bluesky, Mastodon, a search engine or
              another site.
            </li>
            <li>
              To count one person only once, Caribou makes a code from your IP
              address and browser type with a secret key. The code joins the
              visits from your connection and browser for one calendar month.
              Then you get a new one. It is a guess: two people can share a code,
              and one person can get two.
            </li>
            <li>
              The IP address is not saved with the counts. The counting server
              gets it without its last part, only to find the place.
            </li>
            <li>The count never holds your name or your account.</li>
            <li>
              A browser that asks sites not to track it (“Do Not Track” or
              “Global Privacy Control”) is not counted.
            </li>
          </ul>
          <caribou-visit-switch></caribou-visit-switch>` : nothing}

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
              there, and which notifications you saw. Their own privacy rules
              apply.
            </li>
            <li>
              When you put a link in a Bluesky draft, your browser sends the
              first link to Bluesky to get a preview. This happens before you post,
              also if you never post it.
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
            When Caribou changes how it uses data, this page changes too, with
            a new date at the top. You can
            <a href="https://github.com/beatzball/caribou/issues">ask a question on GitHub</a>.
            Everyone can read what you write there, so leave out private details.
          </p>
        </article>
      </caribou-app-shell>
    `
  }
}

export default PrivacyPage
