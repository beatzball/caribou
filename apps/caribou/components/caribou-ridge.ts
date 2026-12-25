import { LitElement, html, css } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { boxReset } from './_shared-styles.js'
import { animalStyles } from './_animal-art.js'
import { BIRDS, RIDGE } from './_ridge-art.js'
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

/** Who looks up at each flight, one after the other: the numbers in `_ridge-art.ts`. */
const LOOKERS = [[4, 2], [1], [0, 2], [3], [4]]

/** In ms. `up`: when the first one looks up. `down`: when it looks down again. */
const FIRST = 3000
const EVERY = 20_000
const NIGHT = { up: 250, down: 4200, lasts: 1500 }
const DAY = { up: 1200, down: 7500, lasts: 11_000 }

/** Tests only: as a new page, which has only the storage. */
export function resetRidge(): void {
  stopped = null
}

/**
 * The scene of the front page (README, "The front page"), with the page's
 * first content on it (the slot). The drawing is decoration: it is hidden
 * from screen readers. It is in the server's HTML and stands still there.
 *
 * It moves only when the Stop button works, never with reduced motion, and
 * only while it is on the screen of a tab that shows: light walks through the
 * northern light, and now and then a star or some birds fly over, and one or
 * two caribou look up at them. Without that no timer runs. The next flight
 * then waits its time again, so none is late.
 */
@customElement('caribou-ridge')
export class CaribouRidge extends LitElement {
  static override styles = [boxReset, animalStyles, css`
    :host { display: block; position: relative; overflow: hidden; }
    .scene { position: absolute; inset: 0; overflow: hidden; background: var(--s0); }
    /* The herd stays at the bottom, at the same size, however tall the content is. */
    .scene > svg:first-child {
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
    .a0 { stroke: var(--a1, #1fe6b0); }
    .a1 { stroke: var(--a2, #18c8c8); }
    .a2 { stroke: var(--a3, #3b8cff); opacity: 0.84; }
    .a3 { stroke: var(--a4, #8a5cff); }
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
      .scene > svg:first-child { height: 560px; }
      .content { padding-block-end: 252px; }
    }

    .head { transform-origin: 126px 82px; }
    /* Only while it moves: Stop puts the head down at once. */
    .moves .head { transition: transform 1.1s cubic-bezier(0.45, 0, 0.25, 1); }
    .up .head { transform: rotate(-27deg); }

    /* They hold on to the top, as the words do, which they must not cross. */
    .star, .birds { position: absolute; inset-block-start: 0; left: 0; opacity: 0; }
    /* Its light part is at 0, 0, and the tail behind it. */
    .star {
      width: 150px; height: 3px; margin: -1.5px 0 0 -150px; transform-origin: 100% 50%; border-radius: 3px;
      color: #fff; background: linear-gradient(to right, transparent, currentColor);
    }
    /* No color: the night, also in a browser without light-dark(). */
    .birds { margin: -40px 0 0 -96px; transform-origin: 96px 40px; color: transparent; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
    @supports (color: light-dark(#000, #fff)) {
      .star { color: light-dark(transparent, #fff); }
      .birds { color: light-dark(#2e4a6e, transparent); }
    }

    @media (prefers-reduced-motion: no-preference) {
      /* Always there, and held until it may move: so the start is no jump. */
      .b { animation: walk 7s linear calc(var(--k) * -0.37s) infinite paused; }
      .moves .b { animation-play-state: running; }
    }
    @media (prefers-reduced-motion: reduce) {
      .stop { display: none; }
    }
    @keyframes walk { 0%, 42%, 100% { opacity: 0.62; } 50% { opacity: 1; } 60% { opacity: 0.7; } }
  `]

  // False on the server and in the first client render.
  @state() private live = false
  @state() private onScreen = true
  /** The tab shows, and the reader has no reduced motion. */
  @state() private mayMove = true

  private _seen?: IntersectionObserver
  private _reduced?: MediaQueryList
  private _timers = new Set<ReturnType<typeof setTimeout>>()
  private _flight?: Animation
  private _turn = 0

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
    this._reduced?.removeEventListener('change', this.follow)
    document.removeEventListener('visibilitychange', this.follow)
    this.land()
    super.disconnectedCallback()
  }

  private watch() {
    // The router can drop a page before its first update.
    if (!this.isConnected) return
    this._reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    this._reduced.addEventListener('change', this.follow)
    document.addEventListener('visibilitychange', this.follow)
    this.follow()
    // After a new connect nothing else has changed: plan the flights again.
    this.requestUpdate()
    if (typeof IntersectionObserver === 'undefined') return
    this._seen = new IntersectionObserver((all) => { this.onScreen = all.at(-1)!.isIntersecting })
    this._seen.observe(this)
  }

  private follow = () => { this.mayMove = !document.hidden && !this._reduced!.matches }

  private get moves(): boolean {
    return this.live && this.isConnected && !stopped && this.onScreen && this.mayMove
  }

  protected override updated() {
    if (!this.moves) this.land()
    else if (!this._timers.size) this.plan(FIRST, this.fly)
  }

  private plan(ms: number, act: () => void) {
    const timer = setTimeout(() => { this._timers.delete(timer); act() }, ms)
    this._timers.add(timer)
  }

  /** Ends the flight and every plan: all are at rest. */
  private land() {
    for (const timer of this._timers) clearTimeout(timer)
    this._timers.clear()
    this._flight?.cancel()
    this._flight = undefined
    for (const el of this.renderRoot.querySelectorAll('.up')) el.classList.remove('up')
  }

  private fly = () => {
    this.plan(EVERY, this.fly)
    const birds = this.renderRoot.querySelector('.birds')!
    // The birds have a color only in the day.
    const day = !/^(transparent|rgba\(.*, 0\))$/.test(getComputedStyle(birds).color)
    const time = day ? DAY : NIGHT
    LOOKERS[this._turn++ % LOOKERS.length]!.forEach((n, i) => {
      const { classList } = this.renderRoot.querySelector(`.n${n}`)!
      this.plan(time.up + i * 350, () => classList.add('up'))
      this.plan(time.down + i * 500, () => classList.remove('up'))
    })
    const [x0, y0, x1, y1, scale] = this.path(day)
    const turn = day ? '' : `rotate(${Math.atan2(y1 - y0, x1 - x0)}rad)`
    const at = (x: number, y: number) => `translate(${x}px, ${y}px) ${turn} scale(${scale})`
    const flyer = day ? birds : this.renderRoot.querySelector('.star')!
    this._flight = flyer.animate(
      [{ transform: at(x0, y0), opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.8 }, { transform: at(x1, y1), opacity: 0 }],
      { duration: time.lasts, easing: day ? 'linear' : 'cubic-bezier(0.3, 0.1, 0.7, 1)' },
    )
  }

  /**
   * From where to where, in px, and the size. It stays clear of the heading:
   * through the open sky beside it, or above it when that is too narrow.
   */
  private path(day: boolean): [x0: number, y0: number, x1: number, y1: number, scale: number] {
    const box = this.getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(this.querySelector('h1') ?? this)
    const words = range.getBoundingClientRect()
    const [top, right, bottom] = [words.top - box.top, words.right - box.left, words.bottom - box.top]
    const end = box.width + 100
    if (box.width - right < 240) {
      const from = Math.max(box.width * 0.55, 220)
      return day ? [from, top - 32, end, 24, 0.6] : [from, 14, end, top - 14, 0.45]
    }
    // The birds come up from below the heading, and are past it before they are as high.
    return day ? [right - 60, bottom + 100, end, bottom + 100 - 0.34 * (end - right + 60), 1]
      : [right + 20, top - 14, end, top - 14 + 0.24 * (end - right), 1]
  }

  private toggle = () => {
    keepStopped(!stopped)
    this.requestUpdate()
  }

  override render() {
    return html`
      <div class="scene ${this.moves ? 'moves' : ''}" aria-hidden="true">${RIDGE}<i class="star"></i><i class="high"></i>${BIRDS}</div>
      <div class="content"><slot></slot></div>
      <caribou-button class="stop" ?hidden=${!this.live} @click=${this.toggle}>${stopped ? 'Start motion' : 'Stop motion'}</caribou-button>
    `
  }
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-ridge': CaribouRidge }
}
