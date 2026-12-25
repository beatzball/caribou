import { LitElement, html, css } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { boxReset } from './_shared-styles.js'
import { animalStyles } from './_animal-art.js'
import { RIDGE } from './_ridge-art.js'
import './caribou-button.js'

/** For this device and every account, like the text size: `stopped`, or nothing. */
const MOTION_KEY = 'caribou.motion'

/**
 * The reader stopped the motion. Null: not read yet. It is kept in the
 * storage for later visits; when that is blocked, only while the app is open.
 */
let stopped: boolean | null = null

function readStopped(): boolean {
  try { return localStorage.getItem(MOTION_KEY) === 'stopped' } catch { return false }
}

function keepStopped(value: boolean): void {
  stopped = value
  try {
    if (value) localStorage.setItem(MOTION_KEY, 'stopped')
    else localStorage.removeItem(MOTION_KEY)
  } catch { /* blocked: `stopped` has it */ }
}

/** Tests only: as a new page, which has only the storage. */
export function resetRidge(): void {
  stopped = null
}

/**
 * The scene of the front page (README, "The front page"), with the page's
 * first content on it (the slot). The drawing is decoration: it is hidden
 * from screen readers. It is in the server's HTML and stands still there. It
 * moves only when the Stop button works, never with reduced motion, and only
 * while it is on the screen.
 */
@customElement('caribou-ridge')
export class CaribouRidge extends LitElement {
  static override styles = [boxReset, animalStyles, css`
    :host { display: block; position: relative; overflow: hidden; }
    .scene { position: absolute; inset: 0; overflow: hidden; background: var(--s0); }
    /* The herd stays at the bottom, at the same size, however tall the content is. */
    .scene > svg {
      /* One pixel lower: a line of the sky showed under it at some heights. */
      position: absolute; inset-block-end: -1px; inset-inline-start: 50%; transform: translateX(-50%);
      height: 100%; max-height: 820px; overflow: visible;
      /* Not wider: the drawing grows with it, and the herd would stand
         behind the words. The land goes on outside of the box. */
      width: min(100%, 1640px);
    }
    .content { position: relative; padding-block-end: 264px; }
    /* The full light. The words stand on it: with more, they are under 4.5:1.
       The blue strands are the brightest ones that the words can reach. */
    .lights { opacity: 0.88; }
    .a2 { opacity: 0.84; }
    .stop { position: absolute; inset-block-end: var(--space-2); inset-inline-end: var(--space-4); --caribou-button-size: 44px; }
    /* On a narrow page the moon of the drawing sets behind the ridge, below
       the words. On a wide page it stands in the open sky, above the heading.
       It holds on to the top there: the drawing holds on to the bottom, and
       would carry it into the heading when the words need more room. */
    .high { display: none; }
    @media (min-width: 861px) {
      .moon { display: none; }
      .high { display: block; position: absolute; inset-block-start: 30px; left: calc(50% + 205px); width: 56px; height: 56px; border-radius: 50%; background: var(--orb); }
    }
    @media (max-width: 860px) {
      .scene > svg { height: 560px; }
      .content { padding-block-end: 252px; }
    }

    /* Each animal passes the walk on to its legs through a custom property:
       a selector cannot reach from here into the copies that <use> makes. */
    .l1, .l3 { animation: var(--walk, none); animation-play-state: var(--play, paused); }
    .l2, .l4 { animation: var(--walk-back, none); animation-play-state: var(--play, paused); }
    .d1 { --step: -0.4s; }
    .d2 { --step: -0.8s; }
    .d3 { --step: -1.1s; }
    @media (prefers-reduced-motion: no-preference) {
      .moves { --play: running; }
      .started .go {
        --walk: swing 1.5s ease-in-out var(--step, 0s) infinite alternate;
        --walk-back: swing 1.5s ease-in-out var(--step, 0s) infinite alternate-reverse;
      }
      .started .herd { animation: drift 60s ease-in-out infinite alternate; animation-play-state: var(--play, paused); }
      .started .lights { animation: glow 8s ease-in-out infinite alternate; animation-play-state: var(--play, paused); }
    }
    @media (prefers-reduced-motion: reduce) {
      .stop { display: none; }
    }
    @keyframes swing { from { transform: rotate(-15deg); } to { transform: rotate(14deg); } }
    @keyframes drift { from { transform: none; } to { transform: translateX(120px); } }
    @keyframes glow { from { opacity: 0.88; } to { opacity: 0.5; } }
  `]

  // False on the server and in the first client render.
  @state() private live = false
  @state() private onScreen = true

  private _seen?: IntersectionObserver

  protected override firstUpdated() {
    // Before the first motion.
    stopped ??= readStopped()
    this.live = true
    this.watch()
  }

  override connectedCallback() {
    super.connectedCallback()
    if (this.hasUpdated) this.watch()
  }

  override disconnectedCallback() {
    this._seen?.disconnect()
    this._seen = undefined
    super.disconnectedCallback()
  }

  private watch() {
    if (typeof IntersectionObserver === 'undefined') return
    this._seen = new IntersectionObserver(([e]) => { this.onScreen = e!.isIntersecting })
    this._seen.observe(this)
  }

  private toggle = () => {
    keepStopped(!stopped)
    this.requestUpdate()
  }

  override render() {
    const moves = this.live && !stopped && this.onScreen
    return html`
      <div class="scene ${this.live ? 'started' : ''} ${moves ? 'moves' : ''}" aria-hidden="true">${RIDGE}<i class="high"></i></div>
      <div class="content"><slot></slot></div>
      <caribou-button class="stop" ?hidden=${!this.live} @click=${this.toggle}>${stopped ? 'Start motion' : 'Stop motion'}</caribou-button>
    `
  }
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-ridge': CaribouRidge }
}
