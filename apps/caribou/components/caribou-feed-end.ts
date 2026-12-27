import { LitElement, html, css, nothing } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import type { FeedSize } from './_home-visit.js'
import { SINCE } from './caribou-feed-size.js'
import { picture, pictureBox } from './_picture.js'
import './caribou-button.js'

// The end of Home: the last visit, or oldest first where the reader stopped
// (README, "Home ends"). `older`: there are posts under it, behind the button, which
// sends `show-older`.
@customElement('caribou-feed-end')
export class CaribouFeedEnd extends LitElement {
  static override styles = [pictureBox, css`
    :host { display: block; padding: var(--space-5) var(--space-4) var(--space-6); border-block-start: 3px solid var(--accent); }
    h2 { margin: 0; font-size: 1.5rem; line-height: 1.25; color: var(--fg-0); }
    p { margin: var(--space-2) 0 0; color: var(--fg-1); }
    caribou-button { margin-block-start: var(--space-4); --caribou-button-size: 44px; }
  `]

  /** No post above it is new. */
  @property({ type: Boolean }) none = false
  @property() since: FeedSize['since'] = 'visit'
  @property({ type: Boolean }) older = false

  private onOlder = () => { this.dispatchEvent(new CustomEvent('show-older', { bubbles: true, composed: true })) }

  override render() {
    const text = this.since === 'today' ? (this.none ? 'No posts today yet.' : 'These are all the posts from today.')
      : this.since === 'first' ? `${this.none ? 'Nothing new' : 'These are all the posts'} since your first visit. Older posts follow.`
      : this.none ? `Nothing new ${SINCE[this.since]}.` : 'You have caught up with Home.'
    return html`<div>
      ${picture('end')}
      <h2>That is all of it.</h2>
      <p>${text}</p>
      ${this.older ? html`<caribou-button data-action="show-older" @click=${this.onOlder}>Show older posts</caribou-button>` : nothing}
    </div>`
  }
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-feed-end': CaribouFeedEnd }
}
