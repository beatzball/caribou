import { expect, test, type Page } from './_fixtures.js'
import { SSR_STATUS } from './_status-card-ssr.js'

// #357: in WebKit a long handle made the page scroll sideways on a phone.

const HANDLE = 'a_very_long_account_name_here@a-very-long-server-name.social.example'
const NAME = 'Averyveryverylongdisplaynamewithnospacesatallinit'

// The real components with fixture data, in the signed-out timeline page.
async function mountCard(page: Page, variant: string) {
  await page.goto('/local')
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await page.waitForFunction(() => !!customElements.get('caribou-status-card'))
  await page.evaluate(async ({ source, variant, handle, name }) => {
    document.body.replaceChildren()
    document.body.style.margin = '0'
    const account = { ...source.account, acct: handle, username: handle.split('@')[0], displayName: name }
    const quoted = { ...source, id: 'q', account, content: '<p>quoted</p>' }
    const inner = { ...source, id: 'i', url: 'https://example.social/@alice/1', account, editedAt: source.createdAt,
      quote: { state: 'accepted', quotedStatus: quoted } }
    const card = document.createElement('caribou-status-card') as HTMLElement & {
      status: unknown; variant: string; updateComplete: Promise<boolean>
    }
    card.variant = variant
    card.status = { ...source, id: 'b', account, reblog: inner }
    document.body.append(card)
    await card.updateComplete
  }, { source: SSR_STATUS, variant, handle: HANDLE, name: NAME })
}

for (const width of [320, 375]) {
  for (const size of [null, 'xl']) {
    for (const variant of ['timeline', 'focused', 'ancestor', 'descendant']) {
      test(`a long handle fits at ${width}px, ${size ?? 'default'} text, ${variant}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 700 })
        await mountCard(page, variant)
        if (size) await page.evaluate((s) => { document.documentElement.dataset.textSize = s }, size)
        await expect(page.locator('caribou-status-quote .acct')).toBeVisible()
        await expect(page.getByRole('button', { name: /^More actions/ })).toBeVisible()
        // Every box inside the card ends inside the screen.
        const wide = await page.evaluate((limit) => {
          const out: string[] = []
          const walk = (root: ParentNode) => {
            for (const el of root.querySelectorAll<HTMLElement>('*')) {
              const r = el.getBoundingClientRect()
              if (r.width > 1 && r.right > limit + 0.5) out.push(`${el.tagName}.${el.className} ${Math.round(r.right)}`)
              if (el.shadowRoot) walk(el.shadowRoot)
            }
          }
          walk(document.querySelector('caribou-status-card')!.shadowRoot!)
          return { out, page: document.documentElement.scrollWidth }
        }, width)
        expect(wide).toEqual({ out: [], page: width })
      })
    }
  }
}

const bare = { blur: false, filter: false, alert: false, inform: false, noOverride: false, reasons: [] }
const BLUESKY = {
  uri: 'at://did:plc:alice/app.bsky.feed.post/1', cid: 'bafyexample', replyDisabled: false, embeddingDisabled: false,
  labels: [], viewerOf: null,
  moderation: { labelersCovered: [], contexts: Object.fromEntries(['contentList', 'contentView', 'contentMedia',
    'avatar', 'banner', 'profileList', 'profileView'].map((key) => [key, bare])) },
}

async function mountPlain(page: Page, network: string) {
  await page.goto('/local')
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await page.waitForFunction(() => !!customElements.get('caribou-status-card'))
  await page.evaluate(async ({ source, network, bluesky }) => {
    document.body.replaceChildren()
    document.body.style.margin = '0'
    const post = { ...source.reblog, repliesCount: 34, reblogsCount: 222, favouritesCount: 1234, card: null }
    if (network === 'bluesky') Object.assign(post, {
      id: bluesky.uri, bluesky,
      account: { ...post.account, acct: 'alice.example.com', bluesky: { did: 'did:plc:alice', handleInvalid: false } },
    })
    const card = document.createElement('caribou-status-card') as HTMLElement & { status: unknown; updateComplete: Promise<boolean> }
    card.status = post
    document.body.append(card)
    await card.updateComplete
  }, { source: SSR_STATUS, network, bluesky: BLUESKY })
  await expect(page.getByRole('button', { name: /^More actions/ })).toBeVisible()
}

// The action bar as the server draws it (before mount), or as it is after.
const layout = (page: Page, mounted: boolean) => page.evaluate(async (mounted) => {
  const card = document.querySelector('caribou-status-card') as HTMLElement & { mounted: boolean; updateComplete: Promise<boolean> }
  card.mounted = mounted
  while (!(await card.updateComplete)) { /* settle */ }
  return {
    height: card.getBoundingClientRect().height,
    menus: card.shadowRoot!.querySelectorAll('caribou-menu').length,
    buttons: [...card.shadowRoot!.querySelectorAll('.actions caribou-icon-button')].map((b) => {
      const r = b.getBoundingClientRect()
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width)]
    }),
  }
}, mounted)

for (const width of [320, 393]) {
  for (const network of ['mastodon', 'bluesky']) {
    test(`the menu arrives without moving the ${network} bar at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 })
      await mountPlain(page, network)
      const before = await layout(page, false)
      const after = await layout(page, true)
      expect([before.menus, after.menus]).toEqual([0, 1])
      expect(after.buttons).toEqual(before.buttons)
      expect(after.height).toBe(before.height)
    })
  }
}

for (const action of ['Copy link', 'Share…']) {
  test(`focus is back on More after a tap on ${action}`, async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } })
      Object.defineProperty(navigator, 'share', { value: async () => { throw new DOMException('cancel', 'AbortError') } })
    })
    await mountPlain(page, 'mastodon')
    const more = page.getByRole('button', { name: /^More actions/ })
    await more.tap()
    await page.getByRole('button', { name: action }).tap()
    await expect(more).toBeFocused()
  })
}
