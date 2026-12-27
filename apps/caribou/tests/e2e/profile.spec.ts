import { expect, test, type Page } from './_fixtures.js'
import { livePage, serverPageReport, watchServerPage } from './_server-page.js'
import { onConsoleError } from './_console.js'

const ACCOUNT = {
  id: 'a1', username: 'alice', acct: 'alice', display_name: 'Alice Example',
  avatar: 'https://example.social/a.png', avatar_static: 'https://example.social/a.png',
  url: 'https://example.social/@alice', header: '', header_static: '', note: '<p>bio of alice</p>',
  followers_count: 3, following_count: 2, statuses_count: 7, locked: false, bot: false,
  discoverable: true, created_at: '2024-01-01T00:00:00.000Z', fields: [], emojis: [],
}

function makeStatus(id: string, content = `<p>post ${id}</p>`) {
  return {
    id, uri: `https://example.social/@alice/${id}`, url: `https://example.social/@alice/${id}`,
    created_at: '2024-01-01T00:00:00.000Z', account: ACCOUNT, content,
    visibility: 'public', sensitive: false, spoiler_text: '',
    media_attachments: [], mentions: [], tags: [], emojis: [],
    reblogs_count: 0, favourites_count: 0, replies_count: 0,
    favourited: false, reblogged: false, bookmarked: false, language: 'en',
  }
}

// The <article> inside each status card's shadow root: there only when the
// card itself has been rendered.
const CARD_BODY = 'article[data-variant]'

// The router hydrates the server-rendered page, builds a second one, then
// swaps them. Until the swap, the visible page is not the live one.
async function settled(page: Page) {
  await page.waitForSelector('litro-outlet[data-litro-settled]', { state: 'attached' })
  await expect(page.locator('litro-outlet > *')).toHaveCount(1)
}

async function signIn(page: Page) {
  await page.addInitScript((account) => {
    const session = {
      userKey: 'alice@example.social', server: 'example.social', token: 'TOKEN',
      vapidKey: '', account, createdAt: 1,
    }
    localStorage.setItem('caribou.users', JSON.stringify([[session.userKey, session]]))
    localStorage.setItem('caribou.activeUserKey', JSON.stringify(session.userKey))
  }, ACCOUNT)
}

// Collects what would show a broken hydration: an uncaught error or a
// console error. Avatar requests to the fake host fail by design.
function trackErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  onConsoleError(page, (m) => {
    if (!/Failed to load resource/.test(m.text())) errors.push(m.text())
  })
  return errors
}

test.describe('/@me — own profile', () => {
  test('signed out: shows the sign-in placeholder, before and after the router settles', async ({ page }) => {
    const errors = trackErrors(page)
    await watchServerPage(page, 'article.auth-required-placeholder')
    await page.goto('/@me')
    // Before the swap the outlet can hold the server-rendered page and the
    // router's next one, each with its own placeholder.
    await expect(livePage(page).getByText(/Your profile shows posts from your signed-in account/)).toBeVisible()
    await settled(page)
    await expect(page.getByText(/Your profile shows posts from your signed-in account/)).toBeVisible()
    await expect(page.locator('caribou-profile')).toHaveCount(0)
    // The server's placeholder was hydrated, not rendered a second time.
    expect(await serverPageReport(page)).toEqual({ sent: 1, atSettle: 1, sameNodes: true, deferred: [] })
    expect(errors).toEqual([])
  })

  test('signed in: loads the profile through the signed-in client', async ({ page }) => {
    const errors = trackErrors(page)
    await signIn(page)
    const lookups: string[] = []
    await page.route('**/api/v1/accounts/lookup*', (route) => {
      lookups.push(new URL(route.request().url()).searchParams.get('acct') ?? '')
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ACCOUNT) })
    })
    // The next page is requested once the "Older posts" link is in view.
    // It must be empty, or the list would grow forever.
    await page.route('**/api/v1/accounts/a1/statuses*', (route) => {
      const u = new URL(route.request().url())
      const body = u.searchParams.get('max_id') ? [] : [makeStatus('s2', '<p>newest post</p>'), makeStatus('s1', '<p>older post</p>')]
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    })
    await page.goto('/@me')
    await settled(page)

    await expect(page.getByText('Alice Example').first()).toBeVisible()
    await expect(page.getByText('bio of alice')).toBeVisible()
    await expect(page.getByText('newest post')).toBeVisible()
    // Exact: the "Older posts" link also contains the words.
    await expect(page.getByText('older post', { exact: true })).toBeVisible()
    await expect(page.locator('caribou-profile caribou-status-card')).toHaveCount(2)
    await expect(page.locator('caribou-profile-tabs a[aria-current="page"]')).toHaveText('posts')
    await expect(page.getByText(/Your profile shows posts/)).toHaveCount(0)
    // Two cards and their action bars fill the viewport; scroll the link
    // into view to load the next page. It comes back empty, so there is
    // nothing more to link to.
    await page.mouse.wheel(0, 2000)
    await expect(page.locator('caribou-profile a[rel="next"]')).toHaveCount(0)
    expect(lookups.every((acct) => acct === 'alice@example.social')).toBe(true)
    expect(errors).toEqual([])
  })

  test('signed in: reads the tab from the address bar', async ({ page }) => {
    await signIn(page)
    await page.route('**/api/v1/accounts/lookup*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ACCOUNT) }))
    const queries: string[] = []
    await page.route('**/api/v1/accounts/a1/statuses*', (route) => {
      const u = new URL(route.request().url())
      queries.push(u.search)
      const body = u.searchParams.get('max_id') ? [] : [makeStatus('m1', '<p>media post</p>')]
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    })
    await page.goto('/@me?tab=media')
    await settled(page)
    await expect(page.getByText('media post')).toBeVisible()
    await expect(page.locator('caribou-profile-tabs a[aria-current="page"]')).toHaveText('media')
    expect(queries.length).toBeGreaterThan(0)
    expect(queries.every((q) => q.includes('only_media=true'))).toBe(true)
  })

  test('signed in: the tabs stay on /@me and switch the list', async ({ page }) => {
    await signIn(page)
    await page.route('**/api/v1/accounts/lookup*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ACCOUNT) }))
    await page.route('**/api/v1/accounts/a1/statuses*', (route) => {
      const u = new URL(route.request().url())
      const body = u.searchParams.get('max_id') ? []
        : u.searchParams.get('only_media') ? [makeStatus('m1', '<p>media post</p>')]
        : [makeStatus('s1', '<p>plain post</p>')]
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    })
    await page.goto('/@me')
    await settled(page)
    await expect(page.getByText('plain post')).toBeVisible()
    const hrefs = await page.locator('caribou-profile-tabs a').evaluateAll((as) => as.map((a) => a.getAttribute('href')))
    expect(hrefs).toEqual(['/@me?tab=posts', '/@me?tab=replies', '/@me?tab=media'])

    await page.locator('caribou-profile-tabs a', { hasText: 'media' }).click()
    await expect(page.getByText('media post')).toBeVisible()
    await expect(page.locator('caribou-profile-tabs a[aria-current="page"]')).toHaveText('media')
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe('/@me?tab=media')
    await expect(page.locator('litro-outlet > *')).toHaveCount(1)
  })

  test('signed in: an empty tab says so', async ({ page }) => {
    await signIn(page)
    await page.route('**/api/v1/accounts/lookup*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ACCOUNT) }))
    await page.route('**/api/v1/accounts/a1/statuses*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }))
    await page.goto('/@me?tab=media')
    await settled(page)
    await expect(page.getByText('No media yet.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0)
  })

  test('signed in: an older page that fails shows an error, and Retry loads it in place', async ({ page }) => {
    await signIn(page)
    await page.route('**/api/v1/accounts/lookup*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ACCOUNT) }))
    let broken = true
    await page.route('**/api/v1/accounts/a1/statuses*', (route) => {
      const maxId = new URL(route.request().url()).searchParams.get('max_id')
      if (maxId && broken) return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"down"}' })
      const body = maxId === 's2' ? [makeStatus('s1', '<p>older post</p>')]
        : maxId ? [] : [makeStatus('s2', '<p>newest post</p>')]
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    })
    await page.goto('/@me')
    await settled(page)
    await expect(page.getByText('newest post')).toBeVisible()
    await page.mouse.wheel(0, 2000)
    const retry = page.getByRole('button', { name: 'Retry' })
    await expect(retry).toBeVisible()
    await expect(page.locator('caribou-profile [role="alert"]')).not.toBeEmpty()
    await expect(page.locator('caribou-profile a[rel="next"]')).toHaveCount(0)
    await expect(page.getByText('newest post')).toBeVisible()

    broken = false
    await retry.click()
    await expect(page.getByText('older post', { exact: true })).toBeVisible()
    await expect(retry).toHaveCount(0)
  })

  test('signed in: pinned posts come first on Posts only, and not again further down', async ({ page }) => {
    await signIn(page)
    await page.route('**/api/v1/accounts/lookup*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ACCOUNT) }))
    const [pin, top, old] = [makeStatus('s1', '<p>pinned post</p>'), makeStatus('s3', '<p>newest post</p>'), makeStatus('s0', '<p>oldest post</p>')]
    await page.route('**/api/v1/accounts/a1/statuses*', (route) => {
      const q = new URL(route.request().url()).searchParams
      const body = q.get('pinned') ? [pin]
        : q.get('only_media') ? (q.get('max_id') ? [] : [pin])
        : q.get('max_id') === 's3' ? [pin, old] : q.get('max_id') ? [] : [top]
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    })
    await page.goto('/@me')
    await settled(page)
    const cards = page.locator('caribou-profile caribou-status-card')
    await expect(cards.first().locator('.pinned')).toHaveText('Pinned')
    await page.mouse.wheel(0, 3000)
    await expect(cards).toHaveCount(3)
    expect(await cards.evaluateAll((all) => all.map((c) => c.getAttribute('data-status-id')))).toEqual(['s1', 's3', 's0'])
    await expect(page.locator('caribou-status-card .pinned')).toHaveCount(1)

    await page.locator('caribou-profile-tabs a', { hasText: 'media' }).click()
    await expect(page.locator('caribou-profile-tabs a[aria-current="page"]')).toHaveText('media')
    await expect(cards).toHaveCount(1)
    await expect(page.locator('caribou-status-card .pinned')).toHaveCount(0)
  })
})

test.describe('/@handle — states that need no upstream', () => {
  test('bare handle with no instance: shows the instance placeholder', async ({ page }) => {
    await page.goto('/@alice')
    await settled(page)
    await expect(page.getByText(/Profiles by bare handle/)).toBeVisible()
  })

  // `.invalid` never resolves, so the lookup fails without leaving the machine.
  test('lookup failure: shows an alert that names the handle', async ({ page }) => {
    await page.goto('/@nobody@example.invalid')
    await settled(page)
    await expect(page.getByRole('alert')).toHaveText("Couldn't load profile @nobody@example.invalid.")
  })
})

// These hit the real fosstodon.org through the server's pageData fetch; no
// browser-level interception can reach a request made in the nitro process.
// Skipped in CI so a build does not depend on upstream uptime.
test.describe('/@handle — server-rendered profile (real upstream)', () => {
  test.skip(!!process.env.CI, 'Hits real upstream; skip in CI')

  // A stable public account on fosstodon.org (the instance admin).
  const PROFILE = '/@kev@fosstodon.org'

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false })

    test('renders the header, the tabs and the cards', async ({ page }) => {
      await page.goto(PROFILE)
      await expect(page.locator('caribou-profile-header .handle')).toHaveText('@kev')
      await expect(page.locator('caribou-profile-header .counts')).toContainText(/\d+\s+Posts/)
      await expect(page.locator('caribou-profile-tabs a')).toHaveText(['posts', 'replies', 'media'])
      expect(await page.locator('caribou-profile caribou-status-card').count()).toBeGreaterThan(0)
      await expect(page.locator('caribou-profile caribou-status-card .status-content').first()).toBeVisible()
      await expect(page.getByText('Loading…')).toHaveCount(0)
    })

    test('"Older posts" is a link to the next page', async ({ page }) => {
      await page.goto(PROFILE)
      const next = page.locator('caribou-profile a[rel="next"][data-sentinel]')
      await expect(next).toBeVisible()
      expect(await next.getAttribute('href')).toMatch(/^\/@kev@fosstodon\.org\?tab=posts&max_id=\d+$/)
    })

    test('"Older posts" loads the next page', async ({ page }) => {
      await page.goto(PROFILE)
      const firstId = await page.locator('caribou-profile caribou-status-card').first().getAttribute('data-status-id')
      await page.locator('caribou-profile a[rel="next"]').click()
      await expect(page).toHaveURL(/\/@kev@fosstodon\.org\?tab=posts&max_id=\d+$/)
      await expect(page.locator('caribou-profile-header .handle')).toHaveText('@kev')
      const nextFirstId = await page.locator('caribou-profile caribou-status-card').first().getAttribute('data-status-id')
      expect(nextFirstId).not.toBeNull()
      expect(nextFirstId).not.toBe(firstId)
    })

    test('a tab is a link to the same profile with that tab selected', async ({ page }) => {
      await page.goto(PROFILE)
      await page.locator('caribou-profile-tabs a', { hasText: 'replies' }).click()
      await expect(page).toHaveURL(/\/@kev@fosstodon\.org\?tab=replies$/)
      await expect(page.locator('caribou-profile-tabs a[aria-current="page"]')).toHaveText('replies')
      await expect(page.locator('caribou-profile-header .handle')).toHaveText('@kev')
      expect(await page.locator('caribou-profile caribou-status-card').count()).toBeGreaterThan(0)
    })
  })

  // A reader who only browses has JavaScript but no session, so the store
  // has no client to page with. The link must stay and still work.
  test('"Older posts" still works with JavaScript and no session', async ({ page }) => {
    await page.goto(PROFILE)
    await settled(page)
    const firstId = await page.locator('caribou-profile caribou-status-card').first().getAttribute('data-status-id')
    const next = page.locator('caribou-profile a[rel="next"]')
    await next.scrollIntoViewIfNeeded()
    // Give the observer time to report the link; it must not remove it.
    await page.waitForTimeout(500)
    await expect(next).toBeVisible()
    await next.click()
    await expect(page).toHaveURL(/\/@kev@fosstodon\.org\?tab=posts&max_id=\d+$/)
    await expect(page.locator('caribou-profile caribou-status-card').first()).not.toHaveAttribute('data-status-id', firstId!)
    expect(await page.locator('caribou-profile caribou-status-card').count()).toBeGreaterThan(0)
  })

  test('a tab click swaps the list without a full page load', async ({ page }) => {
    const errors = trackErrors(page)
    await page.goto(PROFILE)
    await settled(page)
    await page.evaluate(() => { (window as unknown as { __sameDocument: boolean }).__sameDocument = true })
    await page.locator('caribou-profile-tabs a', { hasText: 'replies' }).click()
    await expect(page).toHaveURL(/\/@kev@fosstodon\.org\?tab=replies$/)
    // The old page (posts) and the next one (replies) share the outlet for a
    // moment; follow the one the reader sees.
    await expect(livePage(page).locator('caribou-profile-tabs a[aria-current="page"]')).toHaveText('replies')
    await expect(page.locator('litro-outlet > *')).toHaveCount(1)
    await expect(page.locator('caribou-profile-header .handle')).toHaveText('@kev')
    expect(await page.locator('caribou-profile caribou-status-card').count()).toBeGreaterThan(0)
    expect(await page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument)).toBe(true)
    expect(errors).toEqual([])
  })

  test('hydrates without an error and keeps the server-rendered cards', async ({ page }) => {
    const errors = trackErrors(page)
    await watchServerPage(page, CARD_BODY)
    await page.goto(PROFILE)
    const firstId = await livePage(page).locator('caribou-profile caribou-status-card').first().getAttribute('data-status-id')
    await settled(page)
    // Every card the server sent was hydrated in place: the same nodes, no
    // second copy, and no element left waiting for its parent.
    const report = await serverPageReport(page)
    expect(report?.sent).toBeGreaterThan(0)
    expect(report).toEqual({ sent: report!.sent, atSettle: report!.sent, sameNodes: true, deferred: [] })
    await expect(page.locator('caribou-profile-header .handle')).toHaveText('@kev')
    await expect(page.locator('caribou-profile caribou-status-card').first()).toHaveAttribute('data-status-id', firstId!)
    expect(await page.locator('caribou-profile caribou-status-card').count()).toBeGreaterThan(0)
    await expect(page.getByText('Loading…')).toHaveCount(0)
    expect(errors).toEqual([])
  })
})
