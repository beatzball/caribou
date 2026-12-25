import { afterEach, describe, expect, it } from 'vitest'
import { routeTitle } from '../_route-title.js'
import { startRouteTitles } from '../_route-titles.js'

const url = (path: string) => new URL(path, 'https://example.test')
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
let stop: (() => void) | undefined
afterEach(() => { stop?.(); document.body.replaceChildren(); history.replaceState(null, '', '/') })

describe('rule 1: descriptive route names', () => {
  it.each([
    ['/', 'Welcome'], ['/home', 'Home'], ['/local', 'Local'], ['/public', 'Public'],
    ['/notifications', 'Notifications'], ['/search', 'Search'], ['/search?q=two+words', 'Search: two words'],
    ['/feeds', 'Feeds'], ['/lists', 'Lists'], ['/lists/42', 'List'], ['/bookmarks', 'Bookmarks'],
    ['/settings', 'Settings'], ['/settings/moderation', 'Moderation settings'],
    ['/about', 'About'], ['/privacy', 'Privacy'], ['/changelog', 'Changelog'],
    ['/signin/bluesky', 'Sign in with Bluesky'], ['/blog', 'Blog'], ['/blog/hello-world', 'Post: hello-world'],
    ['/tags/Caf%C3%A9', '#Café'], ['/@alice@example.social', 'Profile'], ['/@alice.example.com/abc', 'Thread'],
    ['/@alice@example.social/followers', 'Followers'], ['/@alice.example.com/following', 'Following'],
  ])('%s names its destination', (path, title) => {
    expect(routeTitle(url(path))).toBe(`${title} · Caribou`)
  })

  it('uses only a supplied visible dynamic name', () => {
    expect(routeTitle(url('/@alice.example.com'), 'Alice')).toBe('Alice · Caribou')
    expect(routeTitle(url('/lists/42'), 'Birdwatching')).toBe('Birdwatching · Caribou')
    expect(routeTitle(url('/@alice.example.com/abc'), 'Alice')).toBe('Thread by Alice · Caribou')
  })
})

it('rule 2: a hidden or departed page cannot overwrite the current title', async () => {
  history.replaceState(null, '', '/lists/42')
  const outlet = document.createElement('litro-outlet')
  document.body.append(outlet)
  const old = document.createElement('page-lists-id')
  old.attachShadow({ mode: 'open' }).innerHTML = '<caribou-list-header></caribou-list-header>'
  const header = old.shadowRoot!.firstElementChild!
  header.attachShadow({ mode: 'open' }).innerHTML = '<h1 data-list-title>Birdwatching</h1>'
  outlet.append(old)
  stop = startRouteTitles(outlet)
  await flush()
  expect(document.title).toBe('Birdwatching · Caribou')
  history.pushState(null, '', '/settings')
  window.dispatchEvent(new PopStateEvent('popstate'))
  expect(document.title).toBe('Settings · Caribou')
  header.shadowRoot!.querySelector('h1')!.textContent = 'Late old name'
  await flush()
  expect(document.title).toBe('Settings · Caribou')
  old.remove()
  header.shadowRoot!.querySelector('h1')!.textContent = 'Detached name'
  await flush()
  expect(document.title).toBe('Settings · Caribou')
})

it('rule 2: a prepared hidden page cannot supply a name before the swap', async () => {
  history.replaceState(null, '', '/lists/42')
  const outlet = document.createElement('litro-outlet')
  document.body.append(outlet)
  const page = document.createElement('page-lists-id')
  page.hidden = true
  page.attachShadow({ mode: 'open' }).innerHTML = '<caribou-list-header></caribou-list-header>'
  const header = page.shadowRoot!.firstElementChild!
  header.attachShadow({ mode: 'open' }).innerHTML = '<h1 data-list-title>Birdwatching</h1>'
  outlet.append(page)
  stop = startRouteTitles(outlet)
  await flush()
  expect(document.title).toBe('List · Caribou')
  page.hidden = false
  await flush()
  expect(document.title).toBe('Birdwatching · Caribou')
})

it.each(['/@did:plc:alice', '/@did:plc:alice/'])('rule 2: a DID-to-handle rewrite keeps the mounted profile title at %s', async (path) => {
  const { replaceDidRoute } = await import('../_bluesky-route.js')
  history.replaceState(null, '', path)
  const outlet = document.createElement('litro-outlet')
  document.body.append(outlet)
  const page = document.createElement('page-handle')
  page.attachShadow({ mode: 'open' }).innerHTML = '<caribou-profile-header></caribou-profile-header>'
  const header = page.shadowRoot!.firstElementChild!
  header.attachShadow({ mode: 'open' }).innerHTML = '<h1>Alice</h1>'
  outlet.append(page)
  stop = startRouteTitles(outlet)
  expect(document.title).toBe('Alice · Caribou')
  replaceDidRoute(window, 'did:plc:alice', { acct: 'alice.example.com', bluesky: { did: 'did:plc:alice', handleInvalid: false } })
  header.shadowRoot!.querySelector('h1')!.textContent = 'Alice Example'
  await flush()
  expect(document.title).toBe('Alice Example · Caribou')
})

it('rule 2: a missing list keeps the route title instead of using the error sentence', async () => {
  history.replaceState(null, '', '/lists/42')
  const outlet = document.createElement('litro-outlet')
  document.body.append(outlet)
  const page = document.createElement('page-lists-id')
  page.attachShadow({ mode: 'open' }).innerHTML = '<caribou-list-header></caribou-list-header>'
  page.shadowRoot!.firstElementChild!.attachShadow({ mode: 'open' }).innerHTML = '<h1>This list does not exist.</h1>'
  outlet.append(page)
  stop = startRouteTitles(outlet)
  await flush()
  expect(document.title).toBe('List · Caribou')
})

it.each(['clear', 'blur', 'filter', 'missing', 'profile-blur'])('rule 2: server and client agree on a %s Bluesky thread', async (state) => {
  const { serverRouteTitle } = await import('../../server/lib/route-title.js')
  const clear = { blur: false, filter: false }
  const status = {
    visibility: 'public',
    account: {
      displayName: 'Alice', username: 'alice', acct: 'alice.example.com',
      bluesky: { moderation: { contexts: { profileList: clear, avatar: clear, profileView: { ...clear, blur: state === 'profile-blur' } } } },
    },
    bluesky: state === 'missing' ? {} : {
      uri: 'at://did:plc:alice/app.bsky.feed.post/post',
      moderation: { contexts: { contentList: clear, contentMedia: clear, contentView: { blur: state === 'blur', filter: state === 'filter' } } },
    },
  }
  history.replaceState(null, '', '/@alice.example.com/post')
  const outlet = document.createElement('litro-outlet')
  document.body.append(outlet)
  const page = document.createElement('page-handle-statusid')
  page.attachShadow({ mode: 'open' }).innerHTML = '<caribou-thread></caribou-thread>'
  const thread = page.shadowRoot!.firstElementChild!
  thread.attachShadow({ mode: 'open' }).innerHTML = '<caribou-status-card variant="focused"></caribou-status-card>'
  const card = thread.shadowRoot!.firstElementChild!
  card.attachShadow({ mode: 'open' }).innerHTML = `<a class="author"><strong${state === 'clear' ? ' data-title-name' : ''}>Alice</strong></a>`
  expect(card).not.toHaveProperty('status')
  outlet.append(page)
  stop = startRouteTitles(outlet)
  await flush()
  const expected = state === 'clear' ? 'Thread by Alice · Caribou' : 'Thread · Caribou'
  expect(serverRouteTitle(url('/@alice.example.com/post'), { kind: 'ok', focused: status })).toBe(expected)
  expect(document.title).toBe(expected)
})

it('rule 2: full load keeps the server title for an un-upgraded Mastodon thread', async () => {
  const { serverRouteTitle } = await import('../../server/lib/route-title.js')
  const address = url('/@alice@example.social/42')
  const data = { kind: 'ok', focused: { id: '42', visibility: 'public', account: { displayName: 'Alice', username: 'alice', acct: 'alice' } } }
  const serverTitle = serverRouteTitle(address, data)
  history.replaceState(null, '', address.pathname)
  const outlet = document.createElement('litro-outlet')
  document.body.append(outlet)
  const page = document.createElement('page-handle-statusid')
  page.attachShadow({ mode: 'open' }).innerHTML = '<caribou-thread></caribou-thread>'
  const thread = page.shadowRoot!.firstElementChild!
  thread.attachShadow({ mode: 'open' }).innerHTML = '<caribou-status-card variant="focused"></caribou-status-card>'
  const card = thread.shadowRoot!.firstElementChild!
  card.attachShadow({ mode: 'open' }).innerHTML = '<a class="author"><strong data-title-name>Alice</strong></a>'
  // Declarative shadow roots exist before the lazy page/card module runs;
  // the corresponding .status property does not.
  expect(card).not.toHaveProperty('status')
  outlet.append(page)
  document.title = serverTitle
  stop = startRouteTitles(outlet)
  expect(document.title).toBe(serverTitle)
  await flush()
  expect(document.title).toBe(serverTitle)

  // A permission change may update only the marker, keeping the same text.
  const name = card.shadowRoot!.querySelector('strong')!
  name.removeAttribute('data-title-name')
  await flush()
  expect(document.title).toBe('Thread · Caribou')
  name.setAttribute('data-title-name', '')
  await flush()
  expect(document.title).toBe(serverTitle)
})
