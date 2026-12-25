// A popular post on the front page: text and links only, ready to show.
// The server makes it (`server/lib/front-posts.ts`).

export interface FrontPost {
  network: 'mastodon' | 'bluesky'
  /** The post's page in Caribou. */
  href: string
  name: string
  acct: string
  /** An https address, or '' for none. */
  avatar: string
  text: string
  createdAt: string
  image: { src: string; alt: string; width: number; height: number } | null
  /** Words for media that the front page does not show, or ''. */
  more: string
}

export interface FrontPosts {
  posts: FrontPost[]
  /** The Mastodon server the posts come from; '' when none does. */
  server: string
}

export const NO_FRONT_POSTS: FrontPosts = { posts: [], server: '' }
