import { LitElement, html, css, nothing } from 'lit'
import { customElement, property, query, state } from 'lit/decorators.js'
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

// Each sign-in takes a number. One that the reader has left behind (new text,
// Back from the page cache) may answer late, and then changes nothing.
let run = 0

function update(change: Partial<Shared>): void {
  shared = { ...shared, ...change }
  for (const form of mounted) form.requestUpdate()
}

/** Tests only: forget what the reader typed. */
export function resetSignin(): void {
  shared = { ...IDLE }
  focusRestored = false
  run++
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

const post = (path: string, body: unknown) => fetch(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

const TOO_MANY = 'Too many tries. Wait a minute and try again.'
const INCOMPLETE = 'Type the full handle, like @alice@example.social or alice.bsky.social, or the name of your server.'

/** Goes to the reader's server. Answers only when that failed, with the message. */
async function startMastodon(server: string, add: boolean): Promise<string | null> {
  try {
    const res = await post('/api/signin/start', add ? { server, add: true } : { server })
    if (res.status === 429) return TOO_MANY
    if (!res.ok) return `Could not reach ${server}. Check the spelling and try again.`
    const { authorizeUrl } = (await res.json()) as { authorizeUrl: string }
    location.href = authorizeUrl
    return null
  } catch {
    return 'Network error — try again.'
  }
}

/** Which network `host` is on, when exactly one says yes. */
async function checkNetwork(host: string): Promise<SigninNetwork | null> {
  try {
    const res = await post('/api/signin/check', { name: host })
    if (!res.ok) return null
    const { mastodon, bluesky } = (await res.json()) as { mastodon?: boolean; bluesky?: boolean }
    return mastodon === bluesky ? null : mastodon ? 'mastodon' : 'bluesky'
  } catch {
    return null
  }
}

async function go(add: boolean): Promise<void> {
  if (shared.busy) return
  let target = settleTarget(readSigninTarget(shared.text), shared.network)
  if (target.kind === 'empty' || target.kind === 'incomplete') return update({ error: INCOMPLETE })
  const mine = ++run
  update({ busy: true, error: null })
  if (target.kind === 'unclear') {
    const network = await checkNetwork(target.host)
    if (mine !== run) return
    if (!network) return update({ busy: false, asking: true })
    update({ network })
    target = settleTarget(target, network)
  }
  const error = target.kind === 'mastodon' ? await startMastodon(target.server, add)
    : target.kind === 'bluesky' ? await startBlueskySignIn(target.account) : null
  if (mine === run) update({ busy: false, error })
}

/**
 * The one sign-in field (README, "Signing in"): `@name@server`, the name of a
 * server, or a Bluesky handle. The text under it says where the reader goes
 * next. Nothing is asked of any server while they type.
 */
@customElement('caribou-signin-form')
export class CaribouSigninForm extends LitElement {
  static override styles = [boxReset, noScriptText, css`
    :host { display: block; }
    form { display: flex; flex-direction: column; gap: var(--space-2); max-width: 400px; margin: 0 auto; }
    label { color: var(--fg-0); font-weight: 600; }
    /* font: inherit, as every other field: the browser's own input font
       is a fixed size, which would not follow the text size setting. Never
       under 16px: iOS zooms the page into a smaller focused field (README,
       Text size). */
    input {
      font: inherit; font-size: max(1em, 16px); min-block-size: 48px;
      padding: var(--space-2) var(--space-3); border-radius: var(--radius-md);
      border: 1px solid var(--input-border); background: var(--bg-1); color: var(--fg-0);
    }
    input::placeholder { color: var(--fg-muted); opacity: 1; }
    input:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    caribou-button { --caribou-button-size: 2.75rem; }
    caribou-button::part(button) { overflow-wrap: anywhere; }
    /* Room for the longest usual answer, so the button does not move as the reader types. */
    .next { min-block-size: 6.5em; color: var(--fg-1); overflow-wrap: anywhere; }
    .next p { margin: 0; }
    .next b { color: var(--fg-0); }
    .choice { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-block-start: var(--space-2); }
    .choice caribou-button { flex: 1 1 10rem; }
    [role="alert"] { color: var(--danger); }
    .vh {
      position: absolute; width: 1px; height: 1px; overflow: hidden;
      clip-path: inset(50%); white-space: nowrap;
    }
  `]

  // Adds an account while signed in: the server sends an error back to
  // `/?add`, and the field takes focus when the form opens.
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
    if (mounted.size === 0) shared = { ...shared, error: null, asking: false }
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
    run++
    update({ busy: false })
  }

  protected override firstUpdated() {
    // Text typed before the app ran.
    if (!shared.text && this.input.value) shared = { ...shared, text: this.input.value }
    this.live = true
    // The router renders this page hidden, shows it, then focuses its outlet
    // (`<litro-outlet>`). The reader goes back into the control they were in,
    // or on `/?add` into the field, once it is shown: a MutationObserver
    // callback runs after the router's synchronous `removeAttribute('hidden')`
    // + `outlet.focus()`. Not the outlet's `focus` event: it does not fire
    // when the outlet already has the focus, as in Safari after a mouse click
    // on a menu button. Not `autofocus`: a browser honours it only once per
    // document. A page that is never shown never takes the focus.
    const page = routedPage(this)
    if (!page?.hasAttribute('hidden')) {
      if (this.add) this.input.focus()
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

  private restoreFocus() {
    // Once: before the focus, so its `focusin` records nothing.
    focusRestored = true
    const at = shared.focus ?? (this.add ? 'account' : null)
    shared = { ...shared, focus: null }
    if (at) this.renderRoot.querySelector<HTMLElement>(`#${at}`)?.focus()
  }

  private onFocusin = (e: FocusEvent) => {
    const { id } = e.target as HTMLElement
    if (!focusRestored && id) shared = { ...shared, focus: id }
  }

  private onInput = () => {
    // New text is a new question: an answer on its way is for the old one.
    if (shared.busy) run++
    update({ text: this.input.value, network: null, asking: false, error: null, busy: false })
    clearTimeout(this._speak)
    this._speak = setTimeout(() => {
      this.spoken = this.renderRoot.querySelector('.next')?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
    }, 700)
  }

  private onSubmit = (e: SubmitEvent) => {
    e.preventDefault()
    // A browser can fill the field with no `input` event.
    if (this.input.value !== shared.text) this.onInput()
    void go(this.add).then(async () => {
      await this.updateComplete
      if (!this.isConnected) return
      if (shared.asking) this.renderRoot.querySelector<HTMLElement>('#is-mastodon')?.focus()
      else if (shared.error === INCOMPLETE) this.input.focus()
    })
  }

  private choose(network: SigninNetwork) {
    update({ network, asking: false })
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>('#go')?.focus())
  }

  private renderNext(target: SigninTarget) {
    const { asking, error } = this.live ? shared : IDLE
    if (error) return html`<p role="alert">${error}</p>`
    switch (target.kind) {
      case 'mastodon':
        return html`<p><b>${target.server}</b> opens, and you sign in there. Caribou does not see your password.</p>`
      case 'bluesky':
        return html`<p>You sign in as <b>${target.account}</b> on Bluesky. Caribou does not see your password.</p>`
      case 'unclear':
        if (!asking) return html`<p>Caribou checks if <b>${target.host}</b> is a Mastodon server or on Bluesky when you continue.</p>`
        return html`<p id="ask">What is <b>${target.host}</b>?</p>
          <div class="choice" role="group" aria-labelledby="ask">
            <caribou-button id="is-mastodon" @click=${() => this.choose('mastodon')}>My Mastodon server</caribou-button>
            <caribou-button id="is-bluesky" @click=${() => this.choose('bluesky')}>${target.url ? 'My Bluesky server' : 'My Bluesky handle'}</caribou-button>
          </div>`
      case 'incomplete':
        return html`<p>Go on: type the full handle, or the name of your server.</p>`
      case 'empty':
        return html`<p>One field for both networks. For Bluesky, type a handle like alice.bsky.social.</p>`
    }
  }

  override render() {
    const { text, network, busy } = this.live ? shared : IDLE
    const target = settleTarget(readSigninTarget(text), network)
    const to = target.kind === 'mastodon' ? ` to ${target.server}` : target.kind === 'bluesky' ? ' to Bluesky' : ''
    // The form has no action: a sign-in ends with a script that keeps the
    // session in this browser, so without JavaScript it has nowhere to go.
    // Enter submits only while this is the form's one text field.
    return html`
      <form novalidate @submit=${this.onSubmit} @focusin=${this.onFocusin}>
        <label for="account">Your handle, or your server</label>
        <input id="account" name="account" type="text" autocomplete="username" autocapitalize="none" autocorrect="off"
          spellcheck="false" placeholder="@alice@example.social" aria-describedby="next" @input=${this.onInput} />
        <div class="next" id="next">
          <p class="no-script">To sign in, turn on JavaScript. You can read without it.</p>
          <div class="needs-script">${this.renderNext(target)}</div>
        </div>
        <span class="vh" role="status">${this.spoken || nothing}</span>
        <caribou-button id="go" class="needs-script" variant="primary" type="submit" ?loading=${busy}>${busy ? 'Connecting…' : `Continue${to}`}</caribou-button>
      </form>
    `
  }
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-signin-form': CaribouSigninForm }
}
