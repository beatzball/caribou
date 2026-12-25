import { expect, test } from '@playwright/test'
import { ALICE, installFixtureAuth, loopbackOrigin, type XrpcAnswer, waitForSignedInHome } from './_bluesky-auth.js'

// Report on Bluesky (#374), through the real SDK and a fake PDS. The report
// goes to the reader's PDS, and a header names the service it is for.

const CID = 'bafyreidsemiehpaya7tpoqfsgxvxkepmwmzfljvdovbvmmiznxuks5injm'
const BSKY_LABELER = 'did:plc:ar7c4by46qjdydhdevvrndac'
const COVERED = { 'atproto-content-labelers': `${BSKY_LABELER};redact` }
const AUTHOR = 'did:plc:erinnnnnnnnnnnnnnnnnnnnn'
const POST = `at://${AUTHOR}/app.bsky.feed.post/3lopenpost1`

function postView() {
  return {
    $type: 'app.bsky.feed.defs#postView',
    uri: POST, cid: CID,
    author: { did: AUTHOR, handle: 'erin.example.com', displayName: 'Erin', labels: [] },
    record: { $type: 'app.bsky.feed.post', createdAt: '2026-11-05T09:30:00.000Z', text: 'open post' },
    replyCount: 0, repostCount: 0, likeCount: 7, quoteCount: 0,
    indexedAt: '2026-11-05T09:30:00.500Z', viewer: {}, labels: [],
  }
}

const fakePds = (reports: unknown[]): XrpcAnswer => (method, url, body) => {
  switch (method) {
    case 'app.bsky.notification.listNotifications':
      return { body: url.searchParams.get('cursor') ? { notifications: [] } : { notifications: [{
        uri: POST, cid: CID, reason: 'mention', isRead: true, indexedAt: '2026-11-05T09:30:00.500Z', labels: [],
        author: postView().author, record: postView().record,
      }] }, headers: COVERED }
    case 'app.bsky.notification.getUnreadCount': return { body: { count: 0 } }
    case 'app.bsky.notification.updateSeen': return { body: {} }
    case 'app.bsky.feed.getPosts': return { body: { posts: [postView()] }, headers: COVERED }
    case 'com.atproto.moderation.createReport': {
      const input = JSON.parse(body ?? '{}') as object
      reports.push(input)
      return { body: { id: 1, ...input, reportedBy: ALICE, createdAt: '2026-11-05T09:30:00.000Z' } }
    }
    case 'app.bsky.labeler.getServices':
      return { body: { views: [{
        $type: 'app.bsky.labeler.defs#labelerViewDetailed',
        uri: `at://${BSKY_LABELER}/app.bsky.labeler.service/self`, cid: CID,
        creator: { did: BSKY_LABELER, handle: 'moderation.bsky.app', labels: [] },
        policies: { labelValues: [] }, indexedAt: '2026-01-01T00:00:00.000Z', labels: [],
      }] } }
    default: return undefined
  }
}

test.describe('Report on Bluesky', () => {
  test.skip(({ browserName }) => browserName === 'webkit' && process.platform === 'darwin',
    'Playwright WebKit on macOS hangs storing a CryptoKey in IndexedDB')

  test("a post's report names Bluesky's moderation service, to the reader and to the PDS", async ({ page, baseURL }) => {
    const origin = loopbackOrigin(baseURL)
    const reports: unknown[] = []
    const proxies: (string | undefined)[] = []
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes('com.atproto.moderation.createReport')) proxies.push(r.headers()['atproto-proxy'])
    })
    await installFixtureAuth(page, { xrpc: fakePds(reports) })
    await page.goto(`${origin}/`)
    await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
    await page.getByRole('tab', { name: 'Bluesky' }).click()
    await page.getByLabel('Bluesky handle').fill('alice.example.com')
    await page.getByRole('tabpanel', { name: 'Bluesky' }).getByRole('button', { name: 'Sign in' }).click()
    await waitForSignedInHome(page, origin)
    await page.getByRole('link', { name: 'Notifications' }).click()
    await page.waitForURL(`${origin}/notifications`)

    const card = page.locator('caribou-status-card').filter({ hasText: 'open post' })
    await card.getByRole('button', { name: 'More actions for post by @erin.example.com' }).click()
    await card.locator('[data-action="report"]').click()
    const dialog = page.getByRole('dialog', { name: 'Report a post by @erin.example.com' })
    await expect(dialog).toContainText('This report goes to Bluesky’s moderation service.')
    expect(reports).toEqual([])
    await dialog.getByLabel('Rude, or harasses someone').check()
    await dialog.getByRole('button', { name: 'Send report' }).click()
    await expect(dialog).toHaveCount(0)
    expect(reports).toEqual([{
      reasonType: 'com.atproto.moderation.defs#reasonRude',
      subject: { $type: 'com.atproto.repo.strongRef', uri: POST, cid: CID },
    }])
    expect(proxies).toEqual([`${BSKY_LABELER}#atproto_labeler`])
  })
})
