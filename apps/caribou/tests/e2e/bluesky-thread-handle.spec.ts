import { expect, test, type Page } from '@playwright/test'
import { submitBlueskySignin } from './_signin.js'
import { ALICE, BOB, installFixtureAuth, loopbackOrigin, type XrpcAnswer, waitForSignedInHome } from './_bluesky-auth.js'

// A signed-in reader clicks a post's time on a Home card (#271). The link
// is `/@<handle>/<rkey>`. The AppView answers `getPosts` with a 500 for a
// handle in the URI (it accepts one in `getPostThread`), so the thread must
// read the post by its DID URI (app README, "Bluesky views").

const CID = 'bafyreidsemiehpaya7tpoqfsgxvxkepmwmzfljvdovbvmmiznxuks5injm'
const BSKY_LABELER = 'did:plc:ar7c4by46qjdydhdevvrndac'
const COVERED = { 'atproto-content-labelers': `${BSKY_LABELER};redact` }
const RKEY = '3lhandlepost'
const POST = `at://${BOB}/app.bsky.feed.post/${RKEY}`
const BOB_AUTHOR = { did: BOB, handle: 'bob.example.com', displayName: 'Bob', labels: [] }

function postView(uri: string) {
  return {
    $type: 'app.bsky.feed.defs#postView',
    uri, cid: CID, author: BOB_AUTHOR,
    record: { $type: 'app.bsky.feed.post', createdAt: '2026-11-05T09:30:00.000Z', text: 'a post by handle' },
    replyCount: 0, repostCount: 0, likeCount: 0, quoteCount: 0,
    indexedAt: '2026-11-05T09:30:00.500Z', viewer: {}, labels: [],
  }
}

const MY_REPLY = {
  ...postView(`at://${ALICE}/app.bsky.feed.post/3lmyreply`),
  author: { did: ALICE, handle: 'alice.example.com', displayName: 'Alice', labels: [] },
  record: {
    $type: 'app.bsky.feed.post', createdAt: '2026-11-05T09:40:00.000Z', text: 'my own reply',
    reply: { root: { uri: POST, cid: CID }, parent: { uri: POST, cid: CID } },
  },
}

interface Pds { getPosts: string[][]; answer: XrpcAnswer }

function fixturePds(): Pds {
  const pds: Pds = {
    getPosts: [],
    answer: (method, url) => {
      switch (method) {
        case 'app.bsky.feed.getTimeline':
          return { body: url.searchParams.get('cursor') ? { feed: [] } : { feed: [{ post: postView(POST) }] }, headers: COVERED }
        case 'app.bsky.feed.getPosts': {
          const uris = url.searchParams.getAll('uris')
          pds.getPosts.push(uris)
          // As the real AppView does for a handle in the URI.
          if (uris.some((u) => !u.startsWith('at://did:'))) {
            return { status: 500, body: { error: 'InternalServerError', message: 'Internal Server Error' } }
          }
          return { body: { posts: uris.map(postView) }, headers: COVERED }
        }
        case 'app.bsky.feed.getPostThread':
          return { body: { thread: { $type: 'app.bsky.feed.defs#threadViewPost', post: postView(POST), replies: [{ $type: 'app.bsky.feed.defs#threadViewPost', post: MY_REPLY, replies: [] }] } }, headers: COVERED }
        case 'app.bsky.actor.getProfile': {
          const actor = url.searchParams.get('actor')
          if (actor !== 'bob.example.com' && actor !== BOB) return undefined
          return { body: { ...BOB_AUTHOR, description: '', followersCount: 0, followsCount: 0, postsCount: 1 }, headers: COVERED }
        }
        case 'app.bsky.actor.getProfiles':
          return { body: { profiles: url.searchParams.getAll('actors').map((did) => ({ ...BOB_AUTHOR, did, viewer: { muted: false, blockedBy: false } })) }, headers: COVERED }
        case 'app.bsky.labeler.getServices':
          return { body: { views: [{
            $type: 'app.bsky.labeler.defs#labelerViewDetailed',
            uri: `at://${BSKY_LABELER}/app.bsky.labeler.service/self`, cid: CID,
            creator: { did: BSKY_LABELER, handle: 'moderation.bsky.app', labels: [] },
            policies: { labelValues: [] }, indexedAt: '2026-01-01T00:00:00.000Z', labels: [],
          }] } }
        case 'app.bsky.notification.getUnreadCount':
          return { body: { count: 0 } }
        default:
          return undefined
      }
    },
  }
  return pds
}

async function signIn(page: Page, origin: string) {
  await page.goto(`${origin}/`)
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await submitBlueskySignin(page, 'alice.example.com')
  await waitForSignedInHome(page, origin)
}

test.describe('a Bluesky post opened by its handle address, signed in (#271)', () => {
  // As in bluesky-signin.spec.ts: Playwright WebKit on macOS hangs storing
  // the SDK's DPoP key in IndexedDB. CI runs WebKit on Linux.
  test.skip(({ browserName }) => browserName === 'webkit' && process.platform === 'darwin',
    'Playwright WebKit on macOS hangs storing a CryptoKey in IndexedDB')

  test('the time link on a Home card opens the thread; getPosts gets only DID URIs', async ({ page, baseURL }) => {
    const origin = loopbackOrigin(baseURL)
    const pds = fixturePds()
    await installFixtureAuth(page, { sub: ALICE, xrpc: pds.answer })
    // The page data the router asks the server for. The server would read
    // the public AppView, which CI must not reach: answer as the server
    // does when that read fails.
    await page.route(`${origin}/@bob.example.com/${RKEY}`, (route) => {
      if (!route.request().headers()['accept']?.includes('application/json')) return route.fallback()
      return route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ kind: 'error', message: 'AppView unreachable', shell: { instance: null }, statusId: RKEY, handle: 'bob.example.com' }),
      })
    })
    await signIn(page, origin)
    // Hold the handle lookup, so the test sees the page while it runs.
    let release: () => void = () => {}
    const held = new Promise<void>((r) => { release = r })
    await page.route('**/xrpc/app.bsky.actor.getProfile?*', async (route) => {
      const actor = new URL(route.request().url()).searchParams.get('actor')
      if (actor === 'bob.example.com' && route.request().method() === 'GET') await held
      return route.fallback()
    })

    const card = page.locator('page-home caribou-status-card').filter({ hasText: 'a post by handle' })
    await card.locator('litro-link.permalink time').click()
    await page.waitForURL(`${origin}/@bob.example.com/${RKEY}`)
    const alert = page.locator('page-handle-statusid [role=alert]')
    // While the lookup runs: the loading shell, and no alert announced.
    await expect(page.locator('page-handle-statusid [role=status][aria-busy=true]')).toBeVisible()
    await expect(alert).toHaveCount(0)
    release()

    const thread = page.locator('page-handle-statusid caribou-thread')
    await expect(thread).toHaveAttribute('statusid', POST)
    await expect(thread.locator('caribou-status-card').filter({ hasText: 'a post by handle' })).toBeVisible()
    await expect(alert).toHaveCount(0)
    // The side bar's list of people; the reader is "You".
    const people = page.locator('page-handle-statusid caribou-conversation').getByRole('listitem')
    await expect(people).toHaveCount(2)
    await expect(people.nth(0).getByRole('button', { name: 'Bob @bob.example.com, Started it, 1 post' })).toBeVisible()
    await expect(people.nth(1).getByRole('button', { name: 'You @alice.example.com, 1 post' })).toBeVisible()
    expect(pds.getPosts.length).toBeGreaterThan(0)
    expect(pds.getPosts.flat().every((u) => u.startsWith('at://did:'))).toBe(true)
  })

  test('the side bar: the writer of a Bluesky post, and a private note that stays in this browser', async ({ page, baseURL }) => {
    const origin = loopbackOrigin(baseURL)
    await page.setViewportSize({ width: 1280, height: 800 })
    await installFixtureAuth(page, { sub: ALICE, xrpc: fixturePds().answer })
    const sent: string[] = []
    page.on('request', (r) => { if (`${r.url()} ${r.postData() ?? ''}`.includes('umbrella')) sent.push(r.url()) })
    await signIn(page, origin)
    const card = page.locator('page-home caribou-status-card').filter({ hasText: 'a post by handle' })
    const writer = page.locator('page-home caribou-right-rail caribou-writer')
    const choose = async () => {
      const box = (await card.locator('.row').boundingBox())!
      await page.mouse.click(box.x + 20, box.y + box.height - 4)
    }
    await choose()
    await expect(writer.getByRole('link', { name: 'Bob @bob.example.com' })).toBeVisible()
    await expect(writer).toContainText('You do not follow them.')
    const note = writer.getByRole('textbox', { name: 'Your note on Bob' })
    await expect(note).toHaveAccessibleDescription(/Bluesky has no private notes, so it stays in this browser\./)
    await note.fill('Has my umbrella.')
    await note.blur()
    await expect(writer.getByRole('status')).toHaveText('Saved.')
    await page.reload()
    await choose()
    await expect(note).toHaveValue('Has my umbrella.')
    expect(await page.evaluate((key) => localStorage.getItem(key), `caribou.notes.${ALICE}@bsky`)).toBe(JSON.stringify({ [BOB]: 'Has my umbrella.' }))
    expect(sent).toEqual([])
  })
})
