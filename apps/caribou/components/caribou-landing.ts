import { LitElement, html, css, nothing } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { effect } from '@preact/signals-core'
import { activeUser, userName, type UserSession } from '@beatzball/caribou-state'
import { boxReset } from './_shared-styles.js'
import { spaClick } from './_spa-link.js'
import './caribou-error-banner.js'
import './caribou-front-posts.js'
import './caribou-ridge.js'
import { NO_FRONT_POSTS, type FrontPosts } from './_front-post.js'
import { signinLeaving } from './caribou-signin-form.js'

/**
 * "You are signed in as @bob@two.example." Only the active account; the
 * account menu lists the rest.
 */
export function signedInAs(active: UserSession | null): string {
  if (!active) return ''
  if (active.network === 'bluesky') return `You are signed in as @${userName(active)} on Bluesky.`
  return `You are signed in as @${userName(active)}@${active.server}.`
}

@customElement('caribou-landing')
export class CaribouLanding extends LitElement {
  static override styles = [boxReset, css`
    :host { display: block; }
    main.add { max-width: 640px; margin: 0 auto; padding: var(--space-6) var(--space-4); }
    h1 { display: flex; align-items: center; gap: var(--space-3); font-size: 2rem; margin: 0 0 var(--space-2) 0; }
    h1 img { flex: none; }
    p { color: var(--fg-1); margin: 0 0 var(--space-5) 0; }
    /* The accounts live in the browser, so this line fills in after
       hydration. It keeps two lines' height from the start, so nothing
       below it moves. A long handle wraps (anywhere: a handle has no
       spaces) onto the second line; past two lines it is cut, and the full
       text is in its title. */
    p.who {
      margin-top: calc(-1 * var(--space-3)); line-height: 1.5; min-height: 3em;
      overflow-wrap: anywhere;
      display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2;
      overflow: hidden;
    }
    /* The scene and the posts share one column width, so their edges line up. */
    .front { inline-size: min(1120px, 100% - 2 * var(--space-4)); margin-inline: auto; }
    .brand { display: flex; align-items: center; gap: var(--space-2); margin: 0; padding-block: var(--space-4); color: var(--fg-0); font-weight: 700; font-size: 1.25rem; }
    .front h1 { display: block; margin-block-start: var(--space-5); font-size: min(clamp(2.25rem, 5vw, 3.75rem), 11vw); line-height: 1.1; letter-spacing: -0.02em; max-width: 20ch; }
    .lead { color: var(--fg-0); font-size: 1.125rem; margin: var(--space-4) 0 0; max-width: 34ch; }
    .signin { max-width: 440px; margin-block-start: var(--space-5); }
    caribou-front-posts { max-width: 640px; padding-block: var(--space-6); }
    .foot { display: flex; flex-wrap: wrap; gap: 0 var(--space-4); padding-block: var(--space-4); }
    .foot a { display: inline-flex; align-items: center; min-height: 44px; color: var(--fg-1); text-decoration-line: underline; }
    @media (max-width: 860px) {
      .front h1 { max-width: none; margin-block-start: var(--space-2); }
      .lead { margin-block-start: var(--space-2); }
      .signin { margin-block-start: var(--space-4); }
    }
    .add caribou-signin-form { max-width: 440px; margin-inline: auto; }
    .cancel { max-width: 440px; margin: var(--space-4) auto 0; text-align: center; }
    .cancel a {
      display: inline-flex; align-items: center; min-height: 44px; padding: 0 var(--space-3);
      color: var(--accent); text-decoration-line: underline;
    }
  `]

  // `/?add`: a signed-in reader adds another account.
  @property({ type: Boolean }) add = false

  // The popular posts, as the server chose them. None on `/?add`.
  @property({ attribute: false }) popular: FrontPosts = NO_FRONT_POSTS

  // Empty on the server and in the first client render, which must match.
  @state() private who = ''

  // `/?add` with no account (a stale link): known only after hydration.
  // Then the page is the plain landing, as there is nothing to add to.
  @state() private signedOut = false

  private _unsubscribe?: () => void

  override connectedCallback() {
    super.connectedCallback()
    this._unsubscribe = effect(() => {
      const active = activeUser.value
      if (this.hasUpdated) this.follow(active)
    })
  }

  override disconnectedCallback() {
    this._unsubscribe?.()
    this._unsubscribe = undefined
    super.disconnectedCallback()
  }

  protected override firstUpdated() {
    this.follow(activeUser.value)
  }

  private follow(active: UserSession | null) {
    this.who = signedInAs(active)
    this.signedOut = active === null
  }

  // A full page load takes the place of the other server's page, when that
  // one is on its way already.
  private onLeave = (e: MouseEvent) => { if (!signinLeaving()) spaClick(e) }

  override render() {
    if (!this.add || this.signedOut) {
      return html`
        <main>
          <caribou-ridge>
            <div class="front">
              <p class="brand"><img src="/logo.png" alt="" width="36" height="36" />Caribou</p>
              <h1>Mastodon and Bluesky, read in one place.</h1>
              <p class="lead">New posts wait until you ask for them.</p>
              <section class="signin" aria-label="Sign in">
                <caribou-error-banner></caribou-error-banner>
                <caribou-signin-form></caribou-signin-form>
              </section>
            </div>
          </caribou-ridge>
          <div class="front"><caribou-front-posts .data=${this.popular}></caribou-front-posts></div>
        </main>
        <footer class="front foot">
          <a href="/privacy" @click=${this.onLeave}>Privacy</a>
          <a href="/about" @click=${this.onLeave}>About</a>
        </footer>
      `
    }
    return html`
      <main class="add">
        <h1><img src="/logo.png" alt="" width="48" height="48" />Add an account</h1>
        <p>Sign in to another account.</p>
        <p class="who" title=${this.who || nothing}>${this.who || nothing}</p>
        <caribou-error-banner></caribou-error-banner>
        <caribou-signin-form add></caribou-signin-form>
        <p class="cancel"><a href="/home" @click=${this.onLeave}>Cancel</a></p>
      </main>
    `
  }
}
