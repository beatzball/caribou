// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { linkPreview, previewHead, previewText } from '../link-preview.js'
import { serverRouteTitle } from '../route-title.js'

const ORIGIN = 'https://caribou.test'
const url = (path: string) => new URL(path, ORIGIN)
// All that a page's data puts in the head: the page title too.
const head = (path: string, data: Record<string, unknown> = {}) =>
  `<title>${serverRouteTitle(url(path), data)}</title>${previewHead(ORIGIN, linkPreview(url(path), data))}`
const canonical = (html: string) => /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1] ?? null

const LOGO = `${ORIGIN}/og-image.png`
const alice = {
  id: '1', acct: 'alice', username: 'alice', displayName: 'Alice', url: 'https://home.zz/@alice',
  note: '<p>Bird &amp; tree</p><p>photos</p>', avatarStatic: 'https://home.zz/a.png',
}
const post = {
  id: '9', url: 'https://home.zz/@alice/9', account: alice, visibility: 'public', sensitive: false, spoilerText: '',
  content: '<p>secret words</p>',
  mediaAttachments: [{ type: 'image', previewUrl: 'https://home.zz/pic.png', url: 'https://home.zz/big.png', description: 'A bird' }],
}
const shell = { instance: 'home.zz' }
const profile = (over: object = {}) => ({ kind: 'ok', shell, account: { ...alice, ...over } })
const thread = (over: object = {}) => ({ kind: 'ok', shell, focused: { ...post, ...over } })

const open = { blur: false, filter: false }
const contexts = (over: object = {}) => ({
  moderation: { contexts: Object.fromEntries(
    ['profileList', 'profileView', 'avatar', 'banner', 'contentList', 'contentView', 'contentMedia'].map((c) => [c, open])
      .concat(Object.entries(over))) },
})
const bsky = { ...alice, acct: 'alice.example.com', bluesky: { did: 'did:plc:alice', handleInvalid: false, ...contexts() } }
const bskyPost = { ...post, account: bsky, bluesky: { uri: 'at://did:plc:alice/app.bsky.feed.post/3k', ...contexts() } }

function expectGeneric(html: string, title: string) {
  for (const s of ['Alice', 'alice', 'secret', 'Bird', 'home.zz', 'canonical', 'og:url']) expect(html, s).not.toContain(s)
  expect(html).toContain(`<title>${title} · Caribou</title>`)
  expect(html).toContain(`<meta property="og:title" content="${title}" />`)
  expect(html).toContain('<meta name="robots" content="noindex" />')
  expect(html).toContain(LOGO)
}

describe('link previews', () => {
  it('a profile has the name, the bio, the avatar and one address for every tab', () => {
    const html = head('/@alice@home.zz?tab=media', profile())
    expect(html).toContain('<meta property="og:title" content="Alice" />')
    expect(html).toContain('<meta name="description" content="Bird &amp; tree photos" />')
    expect(html).toContain('<meta property="og:image" content="https://home.zz/a.png" />')
    expect(html).not.toContain('noindex')
    expect(canonical(html)).toBe(`${ORIGIN}/@alice@home.zz`)
  })

  it('a post has its text and its first image', () => {
    const html = head('/@alice@home.zz/9', thread())
    expect(html).toContain('<meta property="og:title" content="Thread by Alice" />')
    expect(html).toContain('<meta property="og:description" content="secret words" />')
    expect(html).toContain('<meta property="og:image" content="https://home.zz/pic.png" />')
    expect(html).toContain('<meta property="og:image:alt" content="A bird" />')
    expect(html).toContain('content="summary_large_image"')
  })

  it("a post's address has its author's server's id, whichever server answered", () => {
    const remote = { id: '555', account: { ...alice, acct: 'alice@home.zz' } }
    const other = { ...thread(remote), shell: { instance: 'other.zz' } }
    expect(canonical(head('/@alice@home.zz/555?origin=9', other))).toBe(`${ORIGIN}/@alice@home.zz/9`)
    expect(canonical(head('/@alice@home.zz/9', thread()))).toBe(`${ORIGIN}/@alice@home.zz/9`)
    const unknown = { ...thread({ ...remote, url: 'https://home.zz/notes/abc' }), shell: { instance: 'other.zz' } }
    expect(canonical(head('/@alice@home.zz/555', unknown))).toBeNull()
  })

  it.each(['private', 'direct', undefined])('a post with visibility %s says nothing', (visibility) => {
    expectGeneric(head('/@alice@home.zz/9', thread({ visibility })), 'Thread')
  })

  it('a content warning shows only the warning; sensitive media stay out', () => {
    const warned = head('/@alice@home.zz/9', thread({ spoilerText: 'Spiders' }))
    expect(warned).toContain('content="Content warning: Spiders"')
    for (const html of [warned, head('/@alice@home.zz/9', thread({ sensitive: true }))]) {
      expect(html).not.toContain('pic.png')
      expect(html).not.toContain('A bird')
      expect(html).toContain('https://home.zz/a.png')
    }
    expect(warned).not.toContain('secret')
  })

  it.each(['<spoiler>', ' ', '<b></b>'])('a warning of %j, empty once clean, still hides the post', (spoilerText) => {
    const html = head('/@alice@home.zz/9', thread({ spoilerText }))
    expect(html).toContain('<meta name="description" content="Content warning" />')
    for (const s of ['secret', 'pic.png', 'A bird']) expect(html, s).not.toContain(s)
  })

  it('takes a picture from an https address only', () => {
    const http = { ...alice, avatarStatic: 'http://home.zz/a.png' }
    expect(head('/@alice@home.zz', profile(http))).toContain(LOGO)
    const mediaAttachments = [{ ...post.mediaAttachments[0]!, previewUrl: 'http://home.zz/pic.png' }]
    const html = head('/@alice@home.zz/9', thread({ mediaAttachments }))
    expect(html).not.toContain('pic.png')
    expect(html).not.toContain('A bird')
    expect(html).toContain('https://home.zz/a.png')
    expect(head('/@alice@home.zz/9', thread({ mediaAttachments, account: http }))).toContain(LOGO)
  })

  it.each([{ limited: true }, { suspended: true }])('an account with %o is not shown', (over) => {
    expectGeneric(head('/@alice@home.zz', profile(over)), 'Profile')
    expectGeneric(head('/@alice@home.zz/9', thread({ account: { ...alice, ...over } })), 'Thread')
  })

  it('an account that set noindex sends it, on its posts too', () => {
    const tag = '<meta name="robots" content="noindex" />'
    expect(head('/@alice@home.zz', profile({ noindex: true }))).toContain(tag)
    expect(head('/@alice@home.zz/9', thread({ account: { ...alice, noindex: true } }))).toContain(tag)
  })

  it.each(['hidden', 'refused', 'deferred', 'error', 'auth-required', 'not-found'])('%s: no name and no address', (kind) => {
    expectGeneric(head('/@alice.example.com', { kind, shell, account: alice }), 'Profile')
    expect(head('/%40alice.example.com', { kind, shell, account: alice })).not.toContain('alice')
  })

  it('Bluesky: what a label covers stays out, and so does what was not checked', () => {
    const page = (account: object) => head('/@alice.example.com', { kind: 'ok', shell, account })
    expect(canonical(page(bsky))).toBe(`${ORIGIN}/@alice.example.com`)
    const labeled = (over: object) => ({ ...bsky, bluesky: { ...bsky.bluesky, ...contexts(over) } })
    for (const c of ['profileView', 'profileList']) expectGeneric(page(labeled({ [c]: { ...open, blur: true } })), 'Profile')
    expectGeneric(page({ ...bsky, bluesky: { did: 'did:plc:alice', handleInvalid: false } }), 'Profile')
    expect(page(labeled({ avatar: { ...open, blur: true } }))).toContain(LOGO)

    const read = (over: object, account: object = bsky) =>
      head('/@alice.example.com/3k', { kind: 'ok', shell, focused: { ...bskyPost, account, bluesky: { ...bskyPost.bluesky, ...contexts(over) } } })
    expect(canonical(read({}))).toBe(`${ORIGIN}/@alice.example.com/3k`)
    expect(read({})).toContain('pic.png')
    expect(read({ contentMedia: { ...open, blur: true } })).not.toContain('pic.png')
    for (const c of ['contentView', 'contentList']) expectGeneric(read({ [c]: { ...open, filter: true } }), 'Thread')
    expectGeneric(read({}, labeled({ profileView: { ...open, blur: true } })), 'Thread')
  })

  it('other pages have their name, one description and an address with no query', () => {
    const about = head('/about/?x=1')
    expect(about).toContain('<meta property="og:title" content="About" />')
    expect(about).toContain('<meta name="description" content="A client for Mastodon and Bluesky." />')
    expect(about).toContain(LOGO)
    expect(canonical(about)).toBe(`${ORIGIN}/about`)
    expect(head('/')).toContain('<meta property="og:title" content="Caribou" />')
    expect(previewHead(ORIGIN, linkPreview(url('/search?q=private+words')))).not.toContain('private')
  })

  it('escapes every value, and takes no image address that is a script', () => {
    const html = head('/@alice@home.zz', profile({ displayName: '"><script>', note: '&lt;/head&gt;&lt;script&gt;', avatarStatic: 'javascript:x' }))
    expect(html).not.toContain('<script')
    expect(html).not.toContain('</head')
    expect(html).not.toContain('javascript:')
    expect(previewHead('http://x"><script>', { title: 'a' })).not.toContain('<script')
  })

  it('an account with an odd shape costs the preview, not the page', () => {
    expectGeneric(head('/@alice@home.zz', profile({ acct: 5 })), 'Profile')
  })

  it('makes one short line of text from HTML', () => {
    expect(previewText('<p>a<br>b</p><p>&amp;lt; <a href="x">c</a></p>')).toBe('a b &lt; c')
    const long = previewText(`<p>${'🦌'.repeat(300)}</p>`)
    expect([...long]).toHaveLength(200)
    expect(long.endsWith('🦌…')).toBe(true)
  })
})
