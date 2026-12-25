import { LitElement, css, html, nothing, svg, type PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import type { Status } from '@beatzball/caribou-mastodon-client'
import { findShell } from './_shell.js'
import { focusPost } from './_shortcuts.js'
import { TRAIL_MAX, trailPlaces, trailPrints, type Print } from './_trail.js'

const GAP = 16
const EDGE = 24
/** The least room for the prints, and for the times beside them (in rem). */
const ROOM = 36
const TIMES_REM = 4.5

const HOOF = 'M-1.5 7C-8.5 5-9.5-4-4-8-5.5-3-4.5 3-1.5 7zM1.5 7C8.5 5 9.5-4 4-8 5.5-3 4.5 3 1.5 7z'
const bend = (y: number) => Math.sin(y / 47) * 4

const clock = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
const hourOf = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric' })
function day(t: number, width: 'short' | 'long'): string {
  return new Date(t).toLocaleDateString(undefined, Date.now() - t < 6 * 864e5 ? { weekday: width } : { month: width, day: 'numeric' })
}
const dayOf = (t: number) => new Date(t).toDateString()

/**
 * The line of hoof prints beside Home (README, "The trail"). It is an extra:
 * a slider over the posts above the end, in the free space at the left of the
 * timeline that renders it. It hides itself where there is no such space.
 */
@customElement('caribou-trail')
export class CaribouTrail extends LitElement {
  static override styles = css`
    :host { position: absolute; inset-block: 0; right: 100%; }
    :host([hidden]) { display: none; }
    div {
      position: sticky; top: 0; block-size: 100dvh; max-block-size: 100%;
      cursor: pointer; touch-action: none; user-select: none; -webkit-user-select: none;
    }
    div:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: var(--radius-md); }
    svg { display: block; inline-size: 100%; block-size: 100%; }
    text { font-size: .8125rem; fill: var(--fg-muted); font-variant-numeric: tabular-nums; }
    .line { fill: none; stroke: var(--fg-muted); stroke-width: 1.5; stroke-dasharray: 1 7; stroke-linecap: round; opacity: .6; }
    .hoof { fill: transparent; stroke: var(--fg-muted); stroke-width: 1.5; }
    .hoof.read { fill: var(--accent); stroke: var(--accent); }
    .hoof.here { fill: var(--fg-0); stroke: var(--fg-0); }
    .mark { stroke: var(--fg-0); stroke-width: 2; stroke-linecap: round; }
  `

  /** The posts above the end, newest first. */
  @property({ attribute: false }) posts: readonly Status[] = []
  /** Puts a post that was read ahead into the list. */
  @property({ attribute: false }) reach: (id: string) => Promise<void> = async () => {}

  @state() private room = 0
  @state() private tall = 0
  /** The post the reader is at. */
  @state() private at = 0
  /** The end is on the screen. */
  @state() private ended = false

  private prints: Print[] = []
  private places: number[] = []
  private sizes: ResizeObserver | null = null
  private frame = 0
  // Where `go` left the page. The last posts cannot scroll up to the reading
  // line, so the place chosen counts until the page moves again.
  private left: number | null = null
  private wanted = 0
  private dragging = false

  override connectedCallback() {
    super.connectedCallback()
    addEventListener('scroll', this.later, { passive: true })
    addEventListener('resize', this.later)
    const host = (this.getRootNode() as ShadowRoot).host
    if (host && typeof ResizeObserver !== 'undefined') {
      this.sizes = new ResizeObserver(this.later)
      this.sizes.observe(host)
    }
    this.later()
  }

  override disconnectedCallback() {
    removeEventListener('scroll', this.later)
    removeEventListener('resize', this.later)
    this.sizes?.disconnect()
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.wanted++
    super.disconnectedCallback()
  }

  private later = () => { this.frame ||= requestAnimationFrame(() => { this.frame = 0; this.measure() }) }

  private measure() {
    const host = (this.getRootNode() as ShadowRoot).host
    const nav = findShell(this)?.shadowRoot?.querySelector('caribou-nav-rail')
    if (!host || !nav) return
    const box = host.getBoundingClientRect()
    this.room = Math.floor(Math.min(box.left - nav.getBoundingClientRect().right, 130))
    this.tall = Math.floor(Math.min(innerHeight, box.height))
    this.hidden = this.room < ROOM
    if (!this.hidden) this.track()
  }

  /** The cards of the posts, in order. Null: not in the list yet, or hidden. */
  private cards(): (HTMLElement | null)[] {
    const byId = new Map<string, HTMLElement>()
    const cards = (this.getRootNode() as ShadowRoot)
      .querySelectorAll<HTMLElement>('li > caribou-status-card, li > [data-slice] > caribou-status-card')
    for (const card of cards) if (!card.hidden) byId.set(card.dataset.statusId!, card)
    return this.posts.map((s) => byId.get(s.id) ?? null)
  }

  private track() {
    if (this.left !== null && Math.abs(scrollY - this.left) < 2) return
    this.left = null
    // The reading line: a third down the window. At the top of the page it is
    // at the first post, and it comes down as the page starts to move.
    const cards = this.cards()
    const top = cards.find((c) => c)?.getBoundingClientRect().top ?? 0
    const line = Math.min(innerHeight * 0.32, top + 2 * scrollY)
    let at = 0
    for (const [i, card] of cards.entries()) {
      if (!card) continue
      if (card.getBoundingClientRect().top > line) break
      at = i
    }
    this.at = at
    const end = (this.getRootNode() as ShadowRoot).querySelector('[data-end]')
    this.ended = !!end && end.getBoundingClientRect().top < innerHeight * 0.75
  }

  private here(): number {
    if (this.ended && this.left === null) return this.prints.length - 1
    return Math.max(0, this.prints.filter((p) => p.index <= this.at).length - 1)
  }

  private async go(print: number, focus = false) {
    const to = this.prints[Math.max(0, Math.min(print, this.prints.length - 1))]
    if (!to) return
    const mine = ++this.wanted
    await this.reach(this.posts[to.index]!.id)
    if (mine !== this.wanted) return
    const cards = this.cards()
    const card = cards.slice(to.index).find((c) => c) ?? cards.reverse().find((c) => c)
    if (!card) return
    scrollTo({ top: scrollY + card.getBoundingClientRect().top - innerHeight * 0.25, behavior: 'instant' })
    this.at = to.index
    this.ended = false
    if (focus) focusPost(card)
    this.left = scrollY
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const here = this.here()
    const to = {
      ArrowDown: here + 1, ArrowRight: here + 1, ArrowUp: here - 1, ArrowLeft: here - 1,
      PageDown: here + 10, PageUp: here - 10, Home: 0, End: this.prints.length - 1, Enter: here,
    }[e.key]
    if (to === undefined) return
    e.preventDefault()
    void this.go(to, e.key === 'Enter')
  }

  private onPointer = (e: PointerEvent) => {
    if (e.type === 'pointerdown') {
      if (e.button !== 0) return
      this.dragging = true
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    } else if (e.type !== 'pointermove') this.dragging = false
    if (!this.dragging) return
    const y = e.clientY - (e.currentTarget as HTMLElement).getBoundingClientRect().top
    let near = 0
    for (const [i, p] of this.places.entries()) if (Math.abs(p - y) < Math.abs(this.places[near]! - y)) near = i
    if (e.type === 'pointerdown' || near !== this.here()) void this.go(near)
  }

  protected override willUpdate(changed: PropertyValues) {
    if (changed.has('posts')) { this.left = null; this.later() }
    if (!changed.has('posts') && !changed.has('tall')) return
    const bottom = this.tall - EDGE
    this.prints = trailPrints(this.posts, Math.max(1, Math.min(TRAIL_MAX, Math.floor((bottom - EDGE) / GAP) + 1)))
    this.places = trailPlaces(this.prints, EDGE, bottom, GAP + 4)
  }

  private name(p: Print): string {
    const who = this.posts[p.index]!.account
    return `${day(p.named, 'long')} ${clock(p.named)}, ${p.count > 1 ? `${p.count} posts` : who.displayName || who.username}`
  }

  override render() {
    if (this.room < ROOM || this.prints.length < 2) return nothing
    const { room, tall, places, prints } = this
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
    const times = room >= TIMES_REM * rem
    const x = room - 20
    const here = this.here()
    let line = ''
    for (let y = 0; y <= tall; y += 14) line += `${y ? 'L' : 'M'}${(x + bend(y)).toFixed(1)} ${y}`
    let last = -Infinity
    let lastDay = dayOf(prints[0]!.named)
    let lastHour = NaN
    const labels = !times ? nothing : prints.map((p, i) => {
      const hour = new Date(p.named).setMinutes(0, 0, 0)
      if (hour === lastHour || places[i]! - last < rem * 1.4) return nothing
      last = places[i]!
      lastHour = hour
      const newDay = dayOf(p.named) !== lastDay
      lastDay = dayOf(p.named)
      return svg`<text x=${x - 16} y=${places[i]! + 4} text-anchor="end">${newDay ? day(p.named, 'short') : hourOf(p.named)}</text>`
    })
    return html`<div role="slider" tabindex="0" aria-label="Your place in Home" aria-orientation="vertical"
      aria-valuemin="1" aria-valuemax=${prints.length} aria-valuenow=${here + 1} aria-valuetext=${this.name(prints[here]!)}
      style="inline-size:${room}px" @keydown=${this.onKey} @pointerdown=${this.onPointer} @pointermove=${this.onPointer}
      @pointerup=${this.onPointer} @pointercancel=${this.onPointer}>
      <svg aria-hidden="true">
        <path class="line" d=${line}></path>${labels}
        ${prints.map((p, i) => svg`<path d=${HOOF}
          class="hoof ${i < here || this.ended ? 'read' : i === here ? 'here' : ''}"
          transform="translate(${(x + bend(places[i]!) + (i % 2 ? 5 : -5)).toFixed(1)} ${places[i]!.toFixed(1)}) rotate(${i % 2 ? -9 : 9}) scale(${p.count > 1 ? 1 : 0.8})"></path>`)}
        <path class="mark" d="M${room - 5} ${places[here]!}h5"></path>
      </svg>
    </div>`
  }
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-trail': CaribouTrail }
}
