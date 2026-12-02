import { html, css } from 'lit'
import { customElement } from 'lit/decorators.js'
import { LitroPage, pageReset } from '@beatzball/litro/runtime'
import { spaClick } from '../../components/_spa-link.js'

// A LitroPage like every route page, so the router's first swap waits while
// a pointer is down (`components/_first-swap.ts`).
@customElement('page-blog')
export class BlogPage extends LitroPage {
  static override styles = [pageReset, css`
    litro-link, a { color: LinkText; text-decoration: underline; }
    li a { display: inline-flex; align-items: center; min-block-size: 44px; }
    li a:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
  `]

  // The list is static: no server data to read, and no request for it.
  override async onBeforeEnter(): Promise<void> {}

  override render() {
    return html`
      <main>
        <h1>Blog</h1>
        <p>Choose a post:</p>
        <ul>
          <li><a href="/blog/hello-world" @click=${spaClick}>Hello World</a></li>
          <li><a href="/blog/getting-started" @click=${spaClick}>Getting Started</a></li>
          <li><a href="/blog/about-litro" @click=${spaClick}>About Litro</a></li>
        </ul>
        <litro-link href="/">← Back Home</litro-link>
      </main>
    `
  }
}

export default BlogPage
