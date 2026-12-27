import { LitElement, html, css, nothing } from 'lit'
import { customElement, property, query, state } from 'lit/decorators.js'
import { activeUser } from '@beatzball/caribou-state'
import { boxReset, noScriptText } from './_shared-styles.js'
import { startBlueskySignIn } from './_bluesky-session.js'
import { readSigninTarget, settleTarget, type SigninNetwork, type SigninTarget } from './_signin-target.js'
import './caribou-button.js'

/**
 * What the reader typed and chose, and the sign-in in flight, shared by every
 * mounted form. On a full page load the router keeps the server's page live
 * while it renders a second page hidden, then drops the first (#169): the
 * second form goes on where the first was. It is read after the first render,
 * never in it, so the server render and the first client render stay equal.
 */
interface Shared {
  text: string
  /** The reader's answer, or the check's, for a text that can mean both. */
  network: SigninNetwork | null
  /** Neither the text nor the check says which network: the form asks. */
  asking: boolean
  busy: boolean
  error: string | null
  /** The control the reader was in, by its id. */
  focus: string | null
}

const IDLE: Shared = { text: '', network: null, asking: false, busy: false, error: null, focus: null }
let shared: Shared = { ...IDLE }
const mounted = new Set<CaribouSigninForm>()

/**
 * True once a page has been shown and had its focus put back. The swap
 * happens once per page load, so from then on a `focusin` records nothing:
 * a later visit (Cancel, /home, Back) starts at the outlet, as the router
 * means it to (#246).
 */
let focusRestored = false

// The sign-in on its way. New text, leaving the page, and Back from the page
// cache end it: a late answer then moves nobody and changes nothing.
let current: AbortController | null = null
// It settles when the last sign-in did. The next one waits for it: two starts
// at a time would replace each other's sign-in cookie.
let last: Promise<unknown> = Promise.resolve()
// The browser loads the other server's page now, and this page still shows.
let leaving = false

function endSignin(): void {
  current?.abort()
  current = null
  leaving = false
}

/** The browser is on its way to the other server. A link must be a full page load to take its place. */
export const signinLeaving = (): boolean => leaving

function update(change: Partial<Shared>): void {
  shared = { ...shared, ...change }
  for (const form of mounted) form.requestUpdate()
}

/** Tests only: forget what the reader typed. */
export function resetSignin(): void {
  shared = { ...IDLE }
  focusRestored = false
  endSignin()
  last = Promise.resolve()
}

/** The page element `start` is in: the child of `<litro-outlet>`, across shadow roots. */
function routedPage(start: Node): Element | null {
  for (let node: Node | null = start; node;) {
    const parent: Node | null = node.parentNode
    if (parent instanceof Element && parent.localName === 'litro-outlet') return node as Element
    node = parent instanceof ShadowRoot ? parent.host : parent
  }
  return null
}

const post = (path: string, body: unknown, signal: AbortSignal) => fetch(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
  signal,
})

const TOO_MANY = 'Too many tries. Wait a minute and try again.'
const INCOMPLETE = 'Type the full handle, like @alice@example.social or alice.bsky.social, or the name of your server.'

function leaveFor(url: string): void {
  leaving = true
  location.href = url
}

/** Goes to the reader's server, or answers the message why not. */
async function startMastodon(server: string, add: boolean, signal: AbortSignal): Promise<string | null> {
  try {
    const res = await post('/api/signin/start', add ? { server, add: true } : { server }, signal)
    if (res.status === 429) return TOO_MANY
    if (!res.ok) {
      // The server of a handle can have another name than the handle says.
      const fromHandle = readSigninTarget(shared.text).kind === 'mastodon'
      return `Could not reach ${server}. Check the spelling${fromHandle ? ', or type the name of your server.' : ' and try again.'}`
    }
    const { authorizeUrl } = (await res.json()) as { authorizeUrl: string }
    if (!signal.aborted) leaveFor(authorizeUrl)
    return null
  } catch {
    return 'Network error — try again.'
  }
}

function startBluesky(account: string, signal: AbortSignal): Promise<string | null> {
  const ended = new Promise<null>((r) => { signal.addEventListener('abort', () => r(null), { once: true }) })
  return Promise.race([startBlueskySignIn(account, { signal, navigate: leaveFor }), ended])
}

/** Which network `host` is on: one says yes and the other no. Null when that is not sure. */
async function checkNetwork(host: string, signal: AbortSignal): Promise<SigninNetwork | null> {
  try {
    const res = await post('/api/signin/check', { name: host }, signal)
    if (!res.ok) return null
    const { mastodon, bluesky } = (await res.json()) as { mastodon?: boolean | null; bluesky?: boolean | null }
    if (mastodon === true && bluesky === false) return 'mastodon'
    return mastodon === false && bluesky === true ? 'bluesky' : null
  } catch {
    return null
  }
}

async function signin(text: string, chosen: SigninNetwork | null, add: boolean, signal: AbortSignal): Promise<void> {
  const typed = readSigninTarget(text)
  let network = chosen
  if (typed.kind === 'unclear' && !network) {
    network = await checkNetwork(typed.host, signal)
    if (signal.aborted) return
    if (!network) return update({ busy: false, asking: true })
    update({ network })
  }
  const target = settleTarget(typed, network)
  const error = target.kind === 'mastodon' ? await startMastodon(target.server, add, signal)
    : target.kind === 'bluesky' ? await startBluesky(target.account, signal) : null
  // Without an error the other page is on its way: the form stays busy.
  if (signal.aborted || error === null) return
  leaving = false
  // The answer for a name that can be both may be the wrong one: ask again.
  update({ busy: false, error, ...(typed.kind === 'unclear' ? { network: null, asking: true } : {}) })
}

async function go(add: boolean): Promise<void> {
  if (shared.busy) return
  const { text, network } = shared
  if (['empty', 'incomplete'].includes(readSigninTarget(text).kind)) return update({ error: INCOMPLETE })
  endSignin()
  const { signal } = current = new AbortController()
  update({ busy: true, error: null, asking: false })
  const before = last
  last = (async () => {
    await before
    if (!signal.aborted) await signin(text, network, add, signal)
  })()
  await last
}

const ARROW = html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`

/**
 * The one sign-in field (README, "Signing in"): `@name@server`, the name of a
 * server, or a Bluesky handle, with the arrow that sends it. The text under it says where the reader goes
 * next. Nothing is asked of any server while they type.
 */
@customElement('caribou-signin-form')
export class CaribouSigninForm extends LitElement {
  static override styles = [boxReset, noScriptText, css`
    :host { display: block; }
    form { display: flex; flex-direction: column; gap: var(--space-2); }
    label { color: var(--fg-0); font-weight: 600; }
    .field {
      display: flex; align-items: center; gap: var(--space-1); padding: var(--space-1);
      border: 1px solid var(--input-border); border-radius: var(--radius-lg); background: var(--bg-1);
    }
    .field:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 1px; }
    /* font: inherit, as every other field: the browser's own input font
       is a fixed size, which would not follow the text size setting. Never
       under 16px: iOS zooms the page into a smaller focused field (README,
       Text size). */
    input {
      flex: 1; min-inline-size: 0; min-block-size: 44px;
      font: inherit; font-size: max(1em, 16px); padding: var(--space-2) var(--space-3);
      border: 0; border-radius: var(--radius-md); outline: 0; background: none; color: var(--fg-0);
    }
    input::placeholder { color: var(--fg-muted); opacity: 1; }
    /* Quiet with no text, but never out of use: a press says what to type. */
    #go { flex: none; --caribou-button-size: 44px; }
    #go[variant="secondary"] { --caribou-button-bg: var(--bg-2); }
    /* Only the glow is slow: the arrow and its fill would have the same color on the way. */
    #go::part(button) { inline-size: 44px; padding: 0; transition: box-shadow 0.2s; }
    #go[variant="secondary"]::part(button) { border-color: var(--input-border); }
    #go[variant="primary"]::part(button) { opacity: 1; box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 28%, transparent); }
    #go::part(spinner) { inline-size: 20px; block-size: 20px; }
    #go svg { inline-size: 22px; block-size: 22px; pointer-events: none; }
    @media (prefers-reduced-motion: reduce) { #go::part(button) { transition: none; } }
    /* Room for two lines, the usual answer. The field and the arrow are above
       it and never move. A longer one (a long name, the question, an error)
       pushes down what is under the form. */
    .next { min-block-size: 2.8em; font-size: 0.9375rem; line-height: 1.4; color: var(--fg-0); overflow-wrap: anywhere; }
    .next p { margin: 0; }
    .choice { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-block-start: var(--space-2); }
    .choice caribou-button { flex: 1 1 10rem; }
    .choice caribou-button::part(button) { overflow-wrap: anywhere; }
    /* On the front page's scene, the red alone is not clear enough. */
    [role="alert"] { padding: var(--space-2) var(--space-3); border-radius: var(--radius-md); background: var(--bg-1); color: var(--danger); }
    [role="alert"] + p { margin-block-start: var(--space-2); }
    .vh {
      position: absolute; width: 1px; height: 1px; overflow: hidden;
      clip-path: inset(50%); white-space: nowrap;
    }
  `]

  // Adds an account: the server sends an error back to `/?add`, and the field
  // takes focus when the form opens, if someone is signed in.
  @property({ type: Boolean }) add = false

  // False on the server and in the first client render.
  @state() private live = false
  // The words under the field, spoken once the reader stops typing.
  @state() private spoken = ''

  @query('input') private input!: HTMLInputElement

  private _shown?: MutationObserver
  private _speak: ReturnType<typeof setTimeout> | undefined

  override connectedCallback() {
    super.connectedCallback()
    mounted.add(this)
    window.addEventListener('pageshow', this.onPageshow)
  }

  override disconnectedCallback() {
    mounted.delete(this)
    // The reader left the page: a message about the last try goes with it.
    // So does a sign-in on its way (a router swap has a second form mounted).
    if (mounted.size === 0) {
      endSignin()
      shared = { ...shared, error: null, asking: false, busy: false }
    }
    window.removeEventListener('pageshow', this.onPageshow)
    clearTimeout(this._speak)
    this._shown?.disconnect()
    this._shown = undefined
    super.disconnectedCallback()
  }

  /**
   * Back from the authorization server can restore this page from the
   * browser's page cache, with the sign-in still "in flight". It never
   * answers: that page is gone. Forget it, so the form can be sent again
   * (#246).
   */
  private onPageshow = (e: Event) => {
    if (!(e as PageTransitionEvent).persisted) return
    endSignin()
    update({ busy: false })
  }

  protected override firstUpdated() {
    // Text typed before the app ran.
    if (!shared.text && this.input.value) shared = { ...shared, text: this.input.value }
    this.live = true
    // The router renders this page hidden, shows it, then focuses its outlet
    // (`<litro-outlet>`). The reader goes back into the control they were in,
    // or on `/?add`, signed in, into the field, once it is shown: a MutationObserver
    // callback runs after the router's synchronous `removeAttribute('hidden')`
    // + `outlet.focus()`. Not the outlet's `focus` event: it does not fire
    // when the outlet already has the focus, as in Safari after a mouse click
    // on a menu button. Not `autofocus`: a browser honours it only once per
    // document. A page that is never shown never takes the focus.
    const page = routedPage(this)
    if (!page?.hasAttribute('hidden')) {
      if (this.adds) this.input.focus()
      return
    }
    this._shown = new MutationObserver(() => {
      if (page.hasAttribute('hidden')) return
      this._shown?.disconnect()
      this._shown = undefined
      void this.updateComplete.then(() => { if (this.isConnected) this.restoreFocus() })
    })
    this._shown.observe(page, { attributes: true, attributeFilter: ['hidden'] })
  }

  protected override updated() {
    if (this.live && this.input.value !== shared.text) this.input.value = shared.text
  }

  /**
   * `/?add` with an account to add to. Signed out it is the front page, which
   * never takes the focus: on a phone that opens the keyboard over the page.
   */
  private get adds() { return this.add && activeUser.value !== null }

  private restoreFocus() {
    // Once: before the focus, so its `focusin` records nothing.
    focusRestored = true
    const at = shared.focus ?? (this.adds ? 'account' : null)
    shared = { ...shared, focus: null }
    if (at) this.renderRoot.querySelector<HTMLElement>(`#${at}`)?.focus()
  }

  private onFocusin = (e: FocusEvent) => {
    const { id } = e.target as HTMLElement
    if (!focusRestored && id) shared = { ...shared, focus: id }
  }

  private onInput = () => {
    // New text is a new question: a sign-in on its way is for the old one,
    // also when the browser loads the other page already.
    if (leaving) window.stop()
    endSignin()
    update({ text: this.input.value, network: null, asking: false, error: null, busy: false })
    this.quiet()
    this._speak = setTimeout(this.speak, 700)
  }

  private quiet() {
    clearTimeout(this._speak)
    this.spoken = ''
  }

  // Only the part that shows: the text for a page without JavaScript is hidden.
  private speak = () => {
    this.spoken = this.renderRoot.querySelector('.next .needs-script')?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
  }

  private onSubmit = (e: SubmitEvent) => {
    e.preventDefault()
    // A browser can fill the field with no `input` event.
    if (this.input.value !== shared.text) this.onInput()
    // An error and a question speak for themselves.
    this.quiet()
    void go(this.add).then(async () => {
      await this.updateComplete
      if (!this.isConnected) return
      if (shared.asking) this.renderRoot.querySelector<HTMLElement>('#is-mastodon')?.focus()
      else if (shared.error === INCOMPLETE) this.input.focus()
    })
  }

  private choose(network: SigninNetwork) {
    update({ network, asking: false, error: null })
    void this.updateComplete.then(() => {
      this.speak()
      this.renderRoot.querySelector<HTMLElement>('#go')?.focus()
    })
  }

  private renderQuestion(host: string, url: boolean) {
    const answers: [string, SigninNetwork, string][] = [
      ['is-mastodon', 'mastodon', 'My Mastodon server'], ['is-bluesky', 'bluesky', 'My Bluesky handle'],
      ...(url ? [['is-server', 'bluesky-server', 'My Bluesky server'] as [string, SigninNetwork, string]] : []),
    ]
    return html`<p id="ask">What is <b>${host}</b>?</p>
      <div class="choice" role="group" aria-labelledby="ask">${answers.map(([id, network, words]) =>
        html`<caribou-button id=${id} @click=${() => this.choose(network)}>${words}</caribou-button>`)}</div>`
  }

  private renderNext(target: SigninTarget) {
    const { asking, error } = this.live ? shared : IDLE
    const alert = error ? html`<p role="alert">${error}</p>` : nothing
    if (error && !asking) return alert
    switch (target.kind) {
      case 'mastodon':
        return html`<p>You sign in at <b>${target.server}</b>. Caribou does not see your password.</p>`
      case 'bluesky':
        return target.account.startsWith('https://')
          ? html`<p>You sign in at <b>${target.account.slice(8)}</b>, your Bluesky server. Caribou does not see your password.</p>`
          : html`<p>You sign in as <b>${target.account}</b> on Bluesky. Caribou does not see your password.</p>`
      case 'unclear':
        if (!asking) return html`<p>Caribou checks what <b>${target.host}</b> is when you continue.</p>`
        return [alert, this.renderQuestion(target.host, target.url)]
      case 'incomplete':
        return html`<p>Go on: the full handle, or the name of your server.</p>`
      case 'empty':
        return html`<p>Mastodon or Bluesky, like alice.bsky.social.</p>`
    }
  }

  override render() {
    const { text, network, busy } = this.live ? shared : IDLE
    const target = settleTarget(readSigninTarget(text), network)
    const to = target.kind === 'mastodon' ? ` to ${target.server}` : target.kind === 'bluesky' ? ' to Bluesky' : ''
    // The form has no action: a sign-in ends with a script that keeps the
    // session in this browser, so without JavaScript it has nowhere to go.
    // Enter sends it all the same: the field has no name, so that the browser
    // does not put the text into the address.
    // Enter submits only while this is the form's one text field.
    return html`
      <form novalidate @submit=${this.onSubmit} @focusin=${this.onFocusin}>
        <label for="account">Sign in with your handle or server</label>
        <div class="field">
          <input id="account" type="text" autocomplete="username" autocapitalize="none" autocorrect="off"
            spellcheck="false" placeholder="@alice@example.social" aria-describedby="next" @input=${this.onInput} />
          <caribou-button id="go" class="needs-script" type="submit" variant=${target.kind === 'empty' ? 'secondary' : 'primary'}
            label=${busy ? 'Connecting…' : `Continue${to}`} ?loading=${busy}>${busy ? nothing : ARROW}</caribou-button>
        </div>
        <div class="next" id="next">
          <p class="no-script">To sign in, turn on JavaScript. You can read without it.</p>
          <div class="needs-script">${this.renderNext(target)}</div>
        </div>
        <span class="vh" role="status">${this.spoken || nothing}</span>
      </form>
    `
  }
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-signin-form': CaribouSigninForm }
}
