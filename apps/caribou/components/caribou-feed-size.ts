import { LitElement, html, css, nothing } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { HOME_LIMIT, type FeedSize } from './_home-visit.js'
import './caribou-button.js'

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`

export const SINCE = { end: 'since you last caught up', first: 'since your first visit', today: 'today' } as const

/** The title and the line under it. */
export function sizeText({ kind, posts, people, minutes, since, long }: FeedSize): [title: string, detail: string] {
  if (kind === 'first') {
    return ['From here on, Home has an end', 'Caribou remembers up to where you read. Next time, Home tells you how much is new and stops there.']
  }
  const title = `${many(posts, 'post', 'posts')} ${SINCE[since]}`
  // Not "more than": what is not read yet can all be old, or hidden.
  if (kind === 'more') return [`At least ${title}`, long ? 'That is a lot to read.' : '']
  const time = minutes < 1 ? 'less than a minute' : `about ${many(minutes, 'minute', 'minutes')}`
  return [title, `From ${many(people, 'person', 'people')}, ${time}.`]
}

// As long as the two can get while the posts are counted.
const ROOM = [`At least ${HOME_LIMIT} posts since you last caught up`, `From ${HOME_LIMIT} people, about 100 minutes.`] as const

// The line on top of Home: how much there is to read (README, "Home ends").
// "Start from today" sends `start-from-today`.
@customElement('caribou-feed-size')
export class CaribouFeedSize extends LitElement {
  static override styles = css`
    :host { display: block; padding: var(--space-3) var(--space-4) var(--space-4); border-bottom: 1px solid var(--border); }
    h2, p { display: grid; margin: 0; }
    h2 { color: var(--fg-0); font-size: 1.5rem; line-height: 1.25; letter-spacing: -0.01em; text-wrap: balance; }
    p { margin-block-start: var(--space-1); color: var(--fg-1); line-height: 1.5; }
    span, [data-room]::before { grid-area: 1 / 1; }
    /* Holds the room of the longest text while the posts are counted, so
       the posts below do not move when the number comes. */
    [data-room]::before { content: attr(data-room) / ''; visibility: hidden; }
    caribou-button { margin-block-start: var(--space-3); --caribou-button-size: 44px; }
  `

  @property({ attribute: false }) size: FeedSize | null = null
  @property({ type: Boolean }) offer = false

  private onToday = () => { this.dispatchEvent(new CustomEvent('start-from-today', { bubbles: true, composed: true })) }

  override render() {
    if (!this.size) return nothing
    const [title, detail] = sizeText(this.size)
    const room = this.offer && this.size.kind !== 'first'
    return html`<div>
      <h2 data-room=${room ? ROOM[0] : nothing}><span>${title}</span></h2>
      <p data-room=${room ? ROOM[1] : nothing}><span>${detail}</span></p>
      ${this.offer ? html`<caribou-button data-action="start-from-today" @click=${this.onToday}>Start from today</caribou-button>` : nothing}
    </div>`
  }
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-feed-size': CaribouFeedSize }
}
