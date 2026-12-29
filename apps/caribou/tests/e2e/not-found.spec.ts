import { expect, test } from './_fixtures.js'

// An unmatched path gets the 404 page. The status must say so too: a link
// checker, a crawler or a fetch() reads the status, not the heading.
test('an unmatched path answers 404 with a page in the app shell', async ({ request }) => {
  for (const path of ['/no-such-page', '/blog/no-such-post/extra']) {
    const res = await request.get(path)
    expect(res.status(), path).toBe(404)
    expect(res.headers()['content-type']).toContain('text/html')
    const body = await res.text()
    expect(body).toContain('<h1>Page not found</h1>')
    expect(body).toContain('<title>Not found · Caribou</title>')
    expect(body).toContain('name="viewport"')
    expect(body).toContain('<meta name="robots" content="noindex" />')
    expect(body).not.toContain('rel="canonical"')
  }
})

test('the page data of an unmatched path is a 200, so the router can show it', async ({ request }) => {
  const res = await request.get('/no-such-page', { headers: { accept: 'application/json' } })
  expect(res.status()).toBe(200)
  expect(await res.json()).toMatchObject({ kind: 'not-found', path: '/no-such-page' })
})

test('a missing file or API gets a short 404 and no page', async ({ request }) => {
  for (const path of ['/_litro/assets/gone-abc.js', '/api/nope']) {
    const res = await request.get(path)
    expect(res.status(), path).toBe(404)
    expect((await res.text()).length, path).toBeLessThan(500)
  }
})

test('the echoed path is escaped', async ({ request }) => {
  // Playwright encodes the URL; the server escapes whatever decodes out of it.
  const res = await request.get('/<img src=x onerror=alert(1)>')
  expect(res.status()).toBe(404)
  expect(await res.text()).not.toContain('<img src=x')
})

test('a real page still answers 200, with a slash at the end too', async ({ request }) => {
  expect((await request.get('/about')).status()).toBe(200)
  const slash = await request.get('/about/')
  expect(slash.status()).toBe(200)
  expect(await slash.text()).toContain('<title>About · Caribou</title>')
})

test('a server that cannot be read is a 502, and its page data a 200', async ({ request }) => {
  // `zz` is never given to a country, so the name leads to no server.
  expect((await request.get('/@alice@e2e-none.zz')).status()).toBe(502)
  const json = await request.get('/@alice@e2e-none.zz', { headers: { accept: 'application/json' } })
  expect(json.status()).toBe(200)
  expect(await json.json()).toMatchObject({ kind: 'error' })
})

test('on a phone the page fits, stays after the app starts, and leads Home', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const long = `/no-such-page-${'x'.repeat(120)}`
  await page.goto(long)
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
  await expect(page.locator('page-notfound code')).toHaveText(long)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.getByRole('link', { name: 'Go to Home' }).click()
  await page.waitForURL('**/')
  await expect(page.locator('caribou-landing')).toHaveCount(1)
})

// The server and the router must read an address the same way: else the page
// changes after it loaded.
test('an address with needless % codes shows the same page before and after the app starts', async ({ page, request }) => {
  for (const path of ['/%61bout', '/%40alice']) {
    const html = await (await request.get(path)).text()
    const tag = html.match(/<litro-outlet[^>]*>[\s\S]*?<(page-[\w-]+)/)?.[1]
    expect(tag, path).toBeTruthy()
    await page.goto(path)
    await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
    await expect(page.locator(`${tag}:not([hidden])`), path).toBeVisible()
  }
})
