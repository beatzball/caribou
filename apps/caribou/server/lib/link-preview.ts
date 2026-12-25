import type { Account, Status } from '@beatzball/caribou-mastodon-client'
import { httpUrl } from '../../components/_http-url.js'
import { accountPath, originId, postPath } from '../../components/_profile-path.js'
import { profileTitleName, routeTitle, threadTitleName } from '../../components/_route-title.js'
import { APP_NAME, escapeAttr } from './brand-head.js'

// The link-preview tags of one page (README, "Link previews"). Another site
// keeps a copy of them, so they say only what every visitor sees with no
// click: nothing covered, labeled, limited or not public.

const DEFAULT_TEXT = 'A client for Mastodon and Bluesky.'
const MAX_TEXT = 200

interface Preview {
  title: string
  /** The account's name, only when the page may show it. The page's title uses it too. */
  name?: string
  text?: string
  /** An absolute URL; the logo when there is none. */
  image?: { url: string; alt: string; large?: boolean }
  /** A path on this site; no canonical link when there is none. */
  path?: string | null
  noindex?: boolean
}

type Moderation = NonNullable<Account['bluesky']>['moderation']
type Context = keyof NonNullable<Moderation>['contexts']

// A missing decision counts as covered (fail closed).
const covered = (mod: Moderation, ...contexts: Context[]): boolean =>
  contexts.some((c) => { const ui = mod?.contexts[c]; return !ui || ui.blur || ui.filter })

/** Clean HTML as one line of text. The caller escapes it. */
export function previewText(html: string): string {
  const text = html
    .replace(/<br\s*\/?>|<\/(?:p|li|h\d|blockquote|pre)>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(lt|gt|quot|#39|nbsp|amp);/g, (_, name: string) =>
      ({ lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ', amp: '&' })[name]!)
    .replace(/\s+/g, ' ').trim()
  const chars = [...text]
  return chars.length > MAX_TEXT ? `${chars.slice(0, MAX_TEXT - 1).join('').trimEnd()}…` : text
}

const pageName = (url: URL, name?: string): string => routeTitle(url, name).replace(/ · Caribou$/, '')

// Another site shows the picture on its own https page.
function pictureUrl(raw: string | null | undefined): string | undefined {
  const url = httpUrl(raw)
  return url && new URL(url).protocol === 'https:' ? url : undefined
}

function avatarOf(account: Account): Preview['image'] {
  if (account.bluesky && covered(account.bluesky.moderation, 'avatar')) return undefined
  const url = pictureUrl(account.avatarStatic || account.avatar)
  return url ? { url, alt: '' } : undefined
}

/** The name to show, or undefined when the account must not be shown. */
function shownName(account: Account, name: string | undefined): string | undefined {
  if (account.limited || account.suspended) return undefined
  if (account.bluesky && covered(account.bluesky.moderation, 'profileView', 'profileList')) return undefined
  return name
}

function profilePreview(url: URL, account: Account, instance: string): Preview {
  const name = shownName(account, profileTitleName(account))
  if (!name) return { title: pageName(url), noindex: true }
  return {
    title: pageName(url, name),
    name,
    text: previewText(account.note ?? ''),
    image: avatarOf(account),
    path: accountPath(account, instance),
    noindex: account.noindex === true,
  }
}

// A post has one id on each server. Its author's server knows it by the id
// in the post's own address, so that one is the same whoever opens the page.
function postAddress(post: Status, instance: string): string | null {
  if (post.bluesky) return postPath(post)
  const profile = accountPath(post.account, instance)
  const id = originId(post.url) ?? (post.account.acct.includes('@') ? null : post.id)
  return id && profile.startsWith('/@') ? `${profile}/${encodeURIComponent(id)}` : null
}

function threadPreview(url: URL, post: Status, instance: string): Preview {
  const name = shownName(post.account, threadTitleName(post))
  const mod = post.bluesky?.moderation
  if (!name || post.reblog || (post.visibility !== 'public' && post.visibility !== 'unlisted')
    || (post.bluesky && covered(mod, 'contentView', 'contentList'))) return { title: pageName(url), noindex: true }
  // The raw text decides, as on the card: a warning can be empty once clean.
  const warned = !!post.spoilerText
  const warning = previewText(post.spoilerText ?? '')
  const media = post.mediaAttachments?.find((m) => m.type === 'image')
  const mediaUrl = pictureUrl(media?.previewUrl || media?.url)
  const mediaShown = !warned && !post.sensitive && !(post.bluesky && covered(mod, 'contentMedia'))
  return {
    title: pageName(url, name),
    name,
    text: warned ? (warning ? `Content warning: ${warning}` : 'Content warning') : previewText(post.content ?? ''),
    image: mediaShown && mediaUrl
      ? { url: mediaUrl, alt: previewText(media!.description ?? ''), large: true } : avatarOf(post.account),
    path: postAddress(post, instance),
    noindex: post.account.noindex === true,
  }
}

/** `data` is the page's data; undefined for a page that has none. */
export function linkPreview(url: URL, data?: Record<string, unknown>): Preview {
  try {
    return previewOf(url, data)
  } catch {
    // Any server's answer can have an odd shape. It costs the preview, not the page.
    return { title: pageName(url), noindex: true }
  }
}

function previewOf(url: URL, data?: Record<string, unknown>): Preview {
  const path = url.pathname.replace(/\/+$/, '') || '/'
  if (/^\/(@|%40)/i.test(path)) {
    const instance = (data?.shell as { instance?: string | null } | undefined)?.instance ?? ''
    if (data?.kind === 'ok' && data.focused) return threadPreview(url, data.focused as Status, instance)
    if (data?.kind === 'ok' && data.account) return profilePreview(url, data.account as Account, instance)
    // Hidden, refused or failed: the address can name the account, so no link.
    return { title: pageName(url), noindex: true }
  }
  // Nothing is at this address, so it is no page's real one.
  if (data?.kind === 'not-found') return { title: pageName(url), noindex: true }
  return { title: path === '/' ? APP_NAME : pageName(new URL(path, url)), path }
}

/** The tags, escaped, for the page's <head>. `origin` is `resolveOrigin(event)`. */
export function previewHead(origin: string, preview: Preview): string {
  const og = (property: string, content: string) => `<meta property="og:${property}" content="${escapeAttr(content)}" />`
  const text = preview.text || DEFAULT_TEXT
  const { image } = preview
  // Only a path on this site: never `//host`.
  const canonical = preview.path && /^\/(?!\/)/.test(preview.path) ? `${origin}${encodeURI(decodePath(preview.path))}` : null
  return [
    `<meta name="description" content="${escapeAttr(text)}" />`,
    canonical ? `<link rel="canonical" href="${escapeAttr(canonical)}" />${og('url', canonical)}` : '',
    preview.noindex ? '<meta name="robots" content="noindex" />' : '',
    og('title', preview.title), og('description', text),
    image
      ? og('image', image.url) + (image.alt ? og('image:alt', image.alt) : '')
      : og('image', `${origin}/og-image.png`) + og('image:width', '1200') + og('image:height', '630')
        + og('image:alt', `${APP_NAME}: Mastodon and Bluesky in one place. A herd of caribou under the northern lights.`),
    `<meta name="twitter:card" content="${!image || image.large ? 'summary_large_image' : 'summary'}" />`,
  ].join('')
}

// Encoded once, whether the path came encoded or not.
function decodePath(path: string): string {
  try { return decodeURI(path) } catch { return path }
}
