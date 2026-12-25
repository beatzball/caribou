import { expect, test, type Page } from './_fixtures.js'

// The page policy is report-only, so a page works even when the policy is
// wrong. These tests read what the browser reports.
async function watchPolicy(page: Page): Promise<string[]> {
  const reports: string[] = []
  await page.exposeFunction('__reportPolicy', (text: string) => { reports.push(text) })
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as unknown as { __reportPolicy(t: string): void }).__reportPolicy(`${e.effectiveDirective} ${e.blockedURI} ${e.sample}`)
    })
  })
  return reports
}

test('every response has the simple headers, and only pages have the policy', async ({ request }) => {
  for (const path of ['/', '/about', '/no-such-page', '/favicon.ico', '/_litro/app.js', '/api/health', '/signin/done']) {
    const headers = (await request.get(path)).headers()
    expect(headers['x-content-type-options'], path).toBe('nosniff')
    expect(headers['referrer-policy'], path).toBe('strict-origin-when-cross-origin')
    expect(headers['content-security-policy'], path).toMatch(/frame-ancestors '(self|none)'/)
  }
  expect((await request.get('/about')).headers()['content-security-policy']).toBe("frame-ancestors 'self'")
  const page = (await request.get('/about')).headers()
  expect(page['content-security-policy-report-only']).toContain("script-src 'self' 'sha256-")
  expect((await request.get('/api/health')).headers()).not.toHaveProperty('content-security-policy-report-only')
})

test('a page may be kept by the reader\'s browser only, and is asked for again', async ({ request }) => {
  for (const accept of ['text/html', 'application/json']) {
    expect((await request.get('/about', { headers: { accept } })).headers()['cache-control']).toBe('private, no-cache')
  }
  const callback = (await request.get('/signin/bluesky')).headers()
  expect(callback['cache-control']).toBe('no-store')
  expect(callback['referrer-policy']).toBe('no-referrer')
})

test('the browser reports the scripts of another page, so these tests can see a report', async ({ page }) => {
  const reports = await watchPolicy(page)
  await page.goto('/about')
  await page.evaluate(() => { document.head.append(Object.assign(document.createElement('script'), { textContent: 'void 0' })) })
  await expect.poll(() => reports.length).toBeGreaterThan(0)
})

for (const path of ['/', '/about', '/changelog', '/local', '/search', '/settings', '/signin/bluesky', '/@alice@e2e-none.zz']) {
  test(`the policy fits ${path}`, async ({ page }) => {
    const reports = await watchPolicy(page)
    await page.goto(path)
    await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
    expect(reports).toEqual([])
  })
}

test('the policy fits a signed-in timeline with media from any host', async ({ page }) => {
  const reports = await watchPolicy(page)
  await page.addInitScript(() => {
    const userKey = 'alice@example.social'
    localStorage.setItem('caribou.activeUserKey', JSON.stringify(userKey))
    localStorage.setItem('caribou.users', JSON.stringify([[userKey, { userKey, token: 'TOK', server: 'example.social', vapidKey: '' }]]))
  })
  const account = {
    id: '2', username: 'bob', acct: 'bob', display_name: 'Bob', avatar: 'https://media.example.net/a.png',
    avatar_static: 'https://media.example.net/a.png', url: 'https://example.social/@bob', note: '', fields: [], emojis: [],
  }
  await page.route('https://example.social/api/**', (route) => route.fulfill({
    json: new URL(route.request().url()).pathname === '/api/v1/timelines/home' ? [{
      id: '10', created_at: '2026-01-01T00:00:00.000Z', content: '<p>Hello</p>', account, visibility: 'public', spoiler_text: '',
      sensitive: false, media_attachments: [
        { id: '1', type: 'image', url: 'https://media.example.net/i.png', preview_url: 'https://media.example.net/i.png', description: 'An image' },
      ],
      mentions: [], tags: [], emojis: [], reblog: null, card: null, poll: null, url: 'https://example.social/@bob/10',
      uri: 'https://example.social/users/bob/statuses/10', replies_count: 0, reblogs_count: 0, favourites_count: 0,
    }] : [],
  }))
  await page.goto('/')
  await page.waitForURL('**/home')
  await expect(page.locator('caribou-status-card')).toHaveCount(1)
  await expect(page.locator('caribou-status-card').getByText('Hello')).toBeVisible()
  expect(reports).toEqual([])
})
