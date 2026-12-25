import { css, html, type ReactiveController, type ReactiveControllerHost, type TemplateResult } from 'lit'
import { effect } from '@preact/signals-core'
import { activeClient, activeUser } from '@beatzball/caribou-state'

/**
 * For a feed page whose server refused this one: the instance wants a token
 * for the feed (README, "A feed that needs a sign-in"). `reader` is
 * undefined until the first update is done, so the first client render equals
 * the server's. Then it is the server of the active Mastodon account, which
 * the browser reads the feed from with the reader's token, or null when there
 * is no such account.
 */
export class RefusedFeed implements ReactiveController {
  reader: string | null | undefined = undefined
  private dispose: (() => void) | null = null

  constructor(private readonly host: ReactiveControllerHost) {
    host.addController(this)
  }

  hostUpdated() {
    this.dispose ??= effect(() => {
      const mastodon = activeClient.value?.capabilities.network === 'mastodon'
      const reader = (mastodon && activeUser.value?.server) || null
      if (reader === this.reader) return
      this.reader = reader
      this.host.requestUpdate()
    })
  }

  hostDisconnected() {
    this.dispose?.()
    this.dispose = null
  }
}

export const refusedFeedStyles = css`
  .refused { padding: var(--space-4); margin: 0; color: var(--fg-muted); overflow-wrap: anywhere; }
  /* A <noscript> in a declarative shadow root shows nothing, so CSS picks. */
  .refused.no-js { display: none; }
  @media (scripting: none) {
    .refused { display: none; }
    .refused.no-js { display: block; }
  }
`

/**
 * What the page shows when it has no feed to show. One live region, the same
 * node from "Loading…" to the message, so a screen reader announces it. The
 * sign-in link goes to the add-account page: with an account active, `/`
 * forwards to Home. Without `needsToken` the server gave no reason, so the
 * text does not say one.
 */
export function refusedFeedNotice(server: string, reader: string | null | undefined, needsToken: boolean): TemplateResult {
  const out = reader === null
  return html`<div>
    <p class="refused" role="status" aria-busy=${out ? 'false' : 'true'}>${out
      ? html`<span>${needsToken
          ? `${server} shows this feed only to people who are signed in.`
          : `${server} did not give Caribou this feed. It may be only for people who are signed in.`}
          <litro-link href="/?add">Sign in</litro-link> with an account on ${server} to ${needsToken ? 'see it' : 'try again'}.</span>`
      : 'Loading…'}</p>
    <p class="refused no-js">${needsToken
      ? 'This server shows the feed only to people who are signed in.'
      : 'This server did not give Caribou the feed. It may be only for people who are signed in.'} To sign in, turn on JavaScript.</p>
  </div>`
}
