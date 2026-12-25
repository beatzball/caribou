import { expect, test } from '@playwright/test'

// The HTML names the scripts of its page, so the browser asks for them all at
// once. A script that is missing from the list is found one step later; one
// that does not belong there is a wasted download.
for (const path of ['/', '/about', '/local', '/settings', '/tags/caribou', '/lists/1']) {
  test(`${path} preloads the scripts it needs, after its content`, async ({ page, request, browserName }) => {
    const html = await (await request.get(path)).text()
    const links = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]!)
    expect(links.length).toBeGreaterThan(5)
    expect(new Set(links).size).toBe(links.length)
    expect(html.indexOf('rel="modulepreload"')).toBeGreaterThan(html.lastIndexOf('</litro-outlet>'))

    const unused: string[] = []
    page.on('console', (m) => { if (/was preloaded using link/.test(m.text())) unused.push(m.text()) })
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
    expect(failed).toEqual([])
    expect([...loaded].sort()).toEqual([...links].sort())
    if (browserName === 'chromium') expect(unused).toEqual([])
  })
}

test('the data of a client-side navigation has no preload links', async ({ request }) => {
  const body = await (await request.get('/about', { headers: { accept: 'application/json' } })).text()
  expect(body).not.toContain('modulepreload')
})
