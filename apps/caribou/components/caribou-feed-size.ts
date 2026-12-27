import { LitElement, html, css, nothing } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { HOME_LIMIT, type FeedSize } from './_home-visit.js'
import './caribou-button.js'

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`

export const SINCE = { visit: 'since your last visit', end: 'since you last caught up', first: 'since your first visit', today: 'today' } as const

/** The title and the line under it, once some of the posts are read. */
export function leftText(size: FeedSize, oldest = false): [title: string, detail: string] {
  const { kind, posts, left } = size
  if (!left) return sizeText(size, oldest)
  if (left.posts === 0 && kind !== 'more') return [posts === 1 ? 'You have read the new post' : `You have read all ${posts} posts`, '']
  const [, detail] = sizeText(kind === 'exact' ? { ...size, ...left } : size, oldest)
  return [`${left.posts} of ${kind === 'exact' ? '' : 'at least '}${many(posts, 'post', 'posts')} left`, detail]
}

/** The title and the line under it, for all the posts. */
export function sizeText({ kind, posts, people, minutes, since, stopped }: FeedSize, oldest = false): [title: string, detail: string] {
  if (kind === 'first') {
    return ['From here on, Home has an end', 'Caribou remembers this visit. Next time, Home tells you how much is new and stops there.']
  }
  const title = `${many(posts, 'post', 'posts')} ${SINCE[since]}`
  // Not "more than": what is not read yet can all be old, or hidden.
  if (kind === 'more') {
    return [`At least ${title}`, stopped === 'far' ? 'That is a lot to read.'
      : stopped && oldest ? 'Older posts did not load, so the newest are first.' : '']
  }
  if (kind === 'cut') return [`At least ${title}`, `That is a lot, so this starts ${many(posts, 'post', 'posts')} back. Older ones are after the last post.`]
  const time = minutes < 1 ? 'less than a minute' : `about ${many(minutes, 'minute', 'minutes')}`
  return [title, `From ${many(people, 'person', 'people')}, ${time}.`]
}

// As long as the two can get while the posts are counted.
const ROOM = [`At least ${HOME_LIMIT} posts since you last caught up`, `From ${HOME_LIMIT} people, about 100 minutes.`] as const

// The line changes while the reader is far below it, so it always has the
// height of the longest text it can get.
function roomOf(size: FeedSize, oldest: boolean, offer: boolean): [title: string, detail: string] {
  const all = { posts: size.posts, people: size.people, minutes: 0 }
  const texts = [sizeText(size, oldest), leftText({ ...size, left: all }, oldest), leftText({ ...size, left: { ...all, posts: 0 } }, oldest), ...offer ? [ROOM] : []]
  const longest = (i: 0 | 1) => texts.map((t) => t[i]).reduce((a, b) => b.length > a.length ? b : a)
  return [longest(0), longest(1)]
}

// The line on top of Home: how much there is to read (README, "Home ends").
// "Start from today" sends `start-from-today`, "Oldest first" sends
// `oldest-first` with the new state.
@customElement('caribou-feed-size')
export class CaribouFeedSize extends LitElement {
  static override styles = css`
    :host { display: block; padding: var(--space-3) var(--space-4) var(--space-4); border-bottom: 1px solid var(--border); }
    h2, p { display: grid; margin: 0; }
    h2 { color: var(--fg-0); font-size: 1.5rem; line-height: 1.25; letter-spacing: -0.01em; text-wrap: balance; }
    p { margin-block-start: var(--space-1); color: var(--fg-1); line-height: 1.5; }
    span, [data-room]::before { grid-area: 1 / 1; }
    /* Holds the room of the longest text, so the posts below do not move when
       the number comes, or goes down. */
    [data-room]::before { content: attr(data-room) / ''; visibility: hidden; }
    .choices { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-block-start: var(--space-3); }
    caribou-button { --caribou-button-size: 44px; }
  `

  @property({ attribute: false }) size: FeedSize | null = null
  @property({ type: Boolean }) offer = false
  @property({ type: Boolean }) oldest = false

  private onToday = () => { this.dispatchEvent(new CustomEvent('start-from-today', { bubbles: true, composed: true })) }

  private onOldest = () => { this.dispatchEvent(new CustomEvent('oldest-first', { bubbles: true, composed: true, detail: !this.oldest })) }

  override render() {
    if (!this.size) return nothing
    const [title, detail] = leftText(this.size, this.oldest)
    const room = this.size.kind === 'first' ? null : roomOf(this.size, this.oldest, this.offer)
    return html`<div>
      <h2 data-room=${room?.[0] || nothing}><span>${title}</span></h2>
      <p data-room=${room?.[1] || nothing}><span>${detail}</span></p>
      <div class="choices">
        ${this.size.kind !== 'first' ? html`<caribou-button data-action="oldest-first" pressed=${this.oldest ? 'true' : 'false'}
          @click=${this.onOldest}>Oldest first</caribou-button>` : nothing}
        ${this.offer ? html`<caribou-button data-action="start-from-today" @click=${this.onToday}>Start from today</caribou-button>` : nothing}
      </div>
    </div>`
  }
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-feed-size': CaribouFeedSize }
}
