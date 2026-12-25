// "About the writer" on a screen with no side bar: the same panel in a sheet
// from the bottom. The native `<dialog>` keeps focus inside and closes on
// Escape. Client only.
import { LitElement, css, html } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import type { Status } from '@beatzball/caribou-mastodon-client'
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

  @property({ attribute: false }) status: Status | null = null
  @property() instance = ''

  async open(): Promise<void> {
    await this.updateComplete
    const dialog = this.renderRoot.querySelector('dialog')!
    dialog.showModal()
    return new Promise((done) => dialog.addEventListener('close', () => done(), { once: true }))
  }

  private close = () => this.renderRoot.querySelector('dialog')!.close()

  // The backdrop, or a link that leaves the page.
  private onClick = (e: MouseEvent) => {
    const path = e.composedPath()
    if (path[0] === e.currentTarget || path.some((n) => n instanceof HTMLAnchorElement)) this.close()
  }

  override render() {
    return html`<dialog aria-label="About the writer" @click=${this.onClick}>
      <div class="in"><div class="bar"><caribou-button variant="secondary" @click=${this.close}>Close</caribou-button></div>
      <caribou-writer .status=${this.status} instance=${this.instance}></caribou-writer></div>
    </dialog>`
  }
}

/** Opens the sheet; resolves when it closes. */
export async function openWriter(status: Status, instance: string): Promise<void> {
  const el = document.createElement('caribou-writer-sheet') as CaribouWriterSheet
  Object.assign(el, { status, instance })
  document.body.append(el)
  try {
    await el.open()
  } finally {
    el.remove()
  }
}
