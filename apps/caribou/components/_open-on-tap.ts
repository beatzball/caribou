import { popoverShows } from './_open-popovers.js'

// A click on a post's own text opens its thread (#361), like a click on its
// time. The time link stays the way in for a keyboard and a screen reader:
// this adds nothing to the page but a shorter way for a pointer.

// A click inside one of these has its own meaning. `.actions` is the whole
// bar: a tap that just misses a button must not leave the page.
const OWN_MEANING = [
  'a', 'button', 'input', 'label', 'select', 'textarea', 'summary', 'video', 'audio', '[popover]', '.actions',
  // The quoted post opens its own thread. A quote's note is not one.
  '.quote',
  'caribou-status-media', 'caribou-bluesky-video', 'caribou-status-poll', 'caribou-status-link-card',
].join(',')

/** How far a press moves, in CSS pixels, before it is a drag. */
const DRAG = 8
/** How long a press lasts, in ms, before it is not a tap. */
const HOLD = 500

function selectedText(): string {
  return window.getSelection()?.toString() ?? ''
}

/** Reads the presses on one post. Bind its handlers on the post's body. */
export class OpenOnTap {
  // The press under way. Spent: its click opens nothing.
  private press: { x: number; y: number; time: number; spent: boolean } | null = null

  /** `href` gives the post's address now, or null when a tap opens nothing. */
  constructor(private readonly href: () => string | null) {}

  private hrefFor(e: MouseEvent): string | null {
    if (e.defaultPrevented) return null
    for (const node of e.composedPath()) {
      if (node === e.currentTarget) break
      if (node instanceof Element && node.matches(OWN_MEANING)) return null
    }
    const href = this.href()
    // Only Caribou's own thread page; an outside page opens from its link.
    return href?.startsWith('/') ? href : null
  }

  // A press that clears a selection, or that closes a menu, does only that.
  // Both are gone by the time of the click, so they are read here.
  readonly onPointerDown = (e: PointerEvent) => {
    this.unwatch()
    this.press = null
    if (this.hrefFor(e) === null) return
    this.press = { x: e.clientX, y: e.clientY, time: e.timeStamp, spent: selectedText() !== '' || popoverShows() }
    // On the window: a drag can leave the post and come back.
    window.addEventListener('pointermove', this.onPointerMove, { passive: true })
    window.addEventListener('pointerup', this.unwatch)
    window.addEventListener('pointercancel', this.unwatch)
  }

  private onPointerMove = (e: PointerEvent) => { this.checkMove(e) }

  private checkMove(e: MouseEvent) {
    const p = this.press
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > DRAG) p.spent = true
  }

  /** Stops following the press. The card calls it when it leaves the page. */
  readonly unwatch = () => {
    window.removeEventListener('pointermove', this.onPointerMove)
    window.removeEventListener('pointerup', this.unwatch)
    window.removeEventListener('pointercancel', this.unwatch)
  }

  // Ends the press, for either button: the address to open, or null. A click
  // with no press (from a screen reader) is a tap.
  private take(e: MouseEvent): string | null {
    this.unwatch()
    this.checkMove(e)
    const press = this.press
    this.press = null
    const href = this.hrefFor(e)
    if (!href || press?.spent || (press && e.timeStamp - press.time >= HOLD) || selectedText() !== '') return null
    return href
  }

  // The middle button on plain text starts the browser's autoscroll.
  readonly onMouseDown = (e: MouseEvent) => {
    if (e.button === 1 && this.hrefFor(e)) e.preventDefault()
  }

  readonly onClick = (e: MouseEvent) => {
    const href = this.take(e)
    if (!href || e.button !== 0 || e.shiftKey || e.altKey) return
    if (e.metaKey || e.ctrlKey) {
      window.open(href, '_blank', 'noopener')
      return
    }
    void import('@beatzball/litro-router').then(({ LitroRouter }) => LitroRouter.go(href))
  }

  readonly onAuxClick = (e: MouseEvent) => {
    if (e.button !== 1) return
    const href = this.take(e)
    if (!href) return
    e.preventDefault()
    window.open(href, '_blank', 'noopener')
  }
}
