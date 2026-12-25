import { expect, test } from '@playwright/test'

// The HTML names the scripts of its page, so the browser asks for them all at
// once. A script that is missing from the list is found one step later; one
// that does not belong there is a wasted download. A preloaded script is
// itself a download, so the page is loaded without the links to see which
// scripts it needs.
const LINK = /<link rel="modulepreload" href="([^"]+)">/g

for (const path of ['/', '/about', '/local', '/settings', '/tags/caribou', '/lists/1']) {
  test(`${path} preloads the scripts it needs and no other, after its content`, async ({ page }) => {
    let html = ''
    await page.route((url) => url.pathname === path, async (route) => {
      if (route.request().resourceType() !== 'document') return route.fallback()
      const response = await route.fetch()
      html = await response.text()
      await route.fulfill({ response, body: html.replace(LINK, '') })
    })
    const loaded = new Set<string>()
    const failed: string[] = []
    page.on('response', (res) => {
      const { pathname } = new URL(res.url())
      if (!pathname.startsWith('/_litro/assets/')) return
      loaded.add(pathname)
      if (!res.ok()) failed.push(pathname)
    })
    await page.goto(path)
    await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
    await page.waitForLoadState('networkidle')

    const links = [...html.matchAll(LINK)].map((m) => m[1]!)
    expect(links.length).toBeGreaterThan(5)
    expect(new Set(links).size).toBe(links.length)
    expect(html.indexOf('rel="modulepreload"')).toBeGreaterThan(html.lastIndexOf('</litro-outlet>'))
    expect(failed).toEqual([])
    expect([...links].sort()).toEqual([...loaded].sort())
  })
}

test('the data of a client-side navigation has no preload links', async ({ request }) => {
  const body = await (await request.get('/about', { headers: { accept: 'application/json' } })).text()
  expect(body).not.toContain('modulepreload')
})
