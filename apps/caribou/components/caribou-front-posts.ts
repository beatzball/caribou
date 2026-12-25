import { LitElement, html, css, nothing } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { boxReset } from './_shared-styles.js'
import { spaClick } from './_spa-link.js'
import { NO_FRONT_POSTS, type FrontPost, type FrontPosts } from './_front-post.js'

const NETWORK = { mastodon: 'Mastodon', bluesky: 'Bluesky' } as const

// The same on the server and in every browser, so the two renders match.
const DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const day = (iso: string) => (Number.isNaN(Date.parse(iso)) ? '' : DAY.format(new Date(iso)))

/** Where the posts come from, in words. */
export function sourceText({ posts, server }: FrontPosts): string {
  const bluesky = posts.some((p) => p.network === 'bluesky')
  const from = [...(server ? [`posts that are popular on ${server}, a Mastodon server`] : []),
    ...(bluesky ? ["posts from Bluesky's public Discover feed"] : [])].join(', and ')
  return `These are ${from}. Caribou leaves out posts with a warning or a label.`
}

/** The popular posts on the front page (README, "The front page"). It shows only what the server chose. */
@customElement('caribou-front-posts')
export class CaribouFrontPosts extends LitElement {
  static override styles = [boxReset, css`
    :host { display: block; }
    h2 { font-size: 1.5rem; margin: 0 0 var(--space-2); }
    .source { color: var(--fg-1); margin: 0; overflow-wrap: anywhere; }
    ul { list-style: none; margin: 0; padding: 0; }
    article {
      display: grid; grid-template-columns: 44px minmax(0, 1fr); gap: var(--space-3);
      padding-block: var(--space-4); border-bottom: 1px solid var(--border);
    }
    .avatar { inline-size: 44px; block-size: 44px; border-radius: var(--radius-md); background: var(--bg-2); object-fit: cover; }
    .avatar.round { border-radius: 50%; }
    header { display: flex; flex-wrap: wrap; gap: 0 var(--space-2); align-items: baseline; }
    strong, .acct, .text { min-width: 0; overflow-wrap: anywhere; }
    .acct, .meta { color: var(--fg-muted); }
    .meta { font-size: 0.875rem; margin: 0; }
    /* pre-line keeps the author's line breaks. Long posts are cut here; the link has the rest. */
    .text {
      margin: var(--space-2) 0; white-space: pre-line; color: var(--fg-0);
      display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 10; line-clamp: 10; overflow: hidden;
    }
    .picture {
      display: block; inline-size: 100%; block-size: auto; max-block-size: 360px; object-fit: cover;
      border-radius: var(--radius-md); background: var(--bg-2); margin-block: var(--space-2);
    }
    .open { display: inline-flex; align-items: center; min-block-size: 44px; color: var(--accent); text-decoration-line: underline; }
    .open:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: var(--radius-sm); }
  `]

  @property({ attribute: false }) data: FrontPosts = NO_FRONT_POSTS

  private renderPost(post: FrontPost) {
    // As everywhere: round for Bluesky, square for Mastodon (`avatarShape`).
    const avatar = post.network === 'bluesky' ? 'avatar round' : 'avatar'
    return html`<li><article>
      ${post.avatar
        ? html`<img class=${avatar} src=${post.avatar} alt="" width="44" height="44" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`
        : html`<span class=${avatar}></span>`}
      <div>
        <header><strong dir="auto">${post.name}</strong> <span class="acct">@${post.acct}</span></header>
        <p class="meta">${NETWORK[post.network]} · <time datetime=${post.createdAt}>${day(post.createdAt)}</time></p>
        ${post.text ? html`<p class="text" dir="auto">${post.text}</p>` : nothing}
        ${post.image
          ? html`<img class="picture" src=${post.image.src} alt=${post.image.alt} width=${post.image.width} height=${post.image.height} loading="lazy" decoding="async" referrerpolicy="no-referrer" />`
          : nothing}
        ${post.more ? html`<p class="meta">${post.more}</p>` : nothing}
        <a class="open" href=${post.href} aria-label=${`Open the post by ${post.name}`} @click=${spaClick}>Open the post</a>
      </div>
    </article></li>`
  }

  override render() {
    if (!this.data.posts.length) return nothing
    return html`<section aria-labelledby="popular">
      <h2 id="popular">What people read today</h2>
      <p class="source">${sourceText(this.data)}</p>
      <ul role="list">${this.data.posts.map((p) => this.renderPost(p))}</ul>
    </section>`
  }
}

declare global {
  interface HTMLElementTagNameMap { 'caribou-front-posts': CaribouFrontPosts }
}
