// "About the writer" on a screen with no side bar: the same panel in a sheet
// from the bottom. The native `<dialog>` keeps focus inside and closes on
// Escape. The sheet belongs to its card: it shows what the card shows now, and
// closes when the card is gone or covered, on Back, and when the account
// changes. Client only.
import { LitElement, css, html } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { effect } from '@preact/signals-core'
import { activeUserKey } from '@beatzball/caribou-state'
import { followCard, type ShownAuthor, type WriterCard } from './_conversation.js'
import { boxReset } from './_shared-styles.js'
import './caribou-button.js'
import './caribou-writer.js'

@customElement('caribou-writer-sheet')
export class CaribouWriterSheet extends LitElement {
  static override styles = [boxReset, css`
    dialog {
      inline-size: 100%; max-inline-size: 40rem; max-block-size: 85dvh; margin: auto auto 0;
      padding: 0;
      color: var(--fg-0); background: var(--bg-0); border: 1px solid var(--border); border-block-end: 0;
      border-radius: var(--radius-md) var(--radius-md) 0 0; overflow-y: auto;
    }
    dialog::backdrop { background: rgb(0 0 0 / 0.5); }
    .in { padding: 0 var(--space-4) calc(var(--space-4) + env(safe-area-inset-bottom, 0px)); }
    .bar { display: flex; justify-content: flex-end; padding-top: var(--space-2); }
  `]

  @property({ attribute: false }) author: ShownAuthor | null = null
  @property() instance = ''

  private done: (() => void) | null = null
  private closed = new Promise<void>((done) => { this.done = done })

  async open(card: WriterCard): Promise<void> {
    this.author = card.shownAuthor
    this.instance = card.server
    if (!this.author) return
    const stopCard = followCard(card, (author) => { if (author) this.author = author; else this.close() })
    const user = activeUserKey.peek()
    const stopUser = effect(() => { if (activeUserKey.value !== user) this.close() })
    window.addEventListener('popstate', this.close)
    try {
      await Promise.race([this.updateComplete, this.closed])
      if (this.done) this.renderRoot.querySelector('dialog')!.showModal()
      await this.closed
    } finally {
      stopCard()
      stopUser()
      window.removeEventListener('popstate', this.close)
    }
  }

  private close = () => {
    this.done?.()
    this.done = null
    const dialog = this.renderRoot?.querySelector('dialog')
    if (dialog?.open) dialog.close()
  }

  // The backdrop, or a link that leaves the page.
  private onClick = (e: MouseEvent) => {
    const path = e.composedPath()
    if (path[0] === e.currentTarget || path.some((n) => n instanceof HTMLAnchorElement)) this.close()
  }

  override render() {
    return html`<dialog aria-label="About the writer" @click=${this.onClick} @close=${this.close}>
      <div class="in"><div class="bar"><caribou-button variant="secondary" @click=${this.close}>Close</caribou-button></div>
      <caribou-writer .author=${this.author} instance=${this.instance}></caribou-writer></div>
    </dialog>`
  }
}

/** Opens the sheet about a card's writer; resolves when it closes. */
export async function openWriter(card: WriterCard): Promise<void> {
  const el = document.createElement('caribou-writer-sheet') as CaribouWriterSheet
  document.body.append(el)
  try {
    await el.open(card)
  } finally {
    el.remove()
  }
}
