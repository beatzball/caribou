import { expect, test, type Page } from '@playwright/test'

// The router sets the address before a page's code arrives. When the code
// cannot load, the old page must not stay under the new address and title.

async function settled(page: Page) {
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
}
const nav = (page: Page, name: string) =>
  page.locator('litro-outlet > :not([hidden]) caribou-nav-rail').getByRole('link', { name, exact: true })

test('offline, a page that is not loaded yet says so, and Retry opens it', async ({ page, context }) => {
  await page.goto('/about')
  await settled(page)
  await page.evaluate(() => window.scrollTo(0, 200))
  await context.setOffline(true)
  await nav(page, 'Settings').click()

  await expect(page).toHaveURL(/\/settings$/)
  await expect(page).toHaveTitle('Settings · Caribou')
  const alert = page.getByRole('alert').filter({ hasText: 'This page could not load' })
  await expect(alert).toContainText('You are offline')
  await expect(page.locator('page-about')).toHaveCount(0)
  await expect(page.locator('litro-outlet')).toBeFocused()

  // Still offline: the message stays, and says so. (Playwright's offline
  // Firefox answers a fetch with an empty 200, so fail this one here.)
  await page.route('**/api/health', (route) => route.abort())
  const retry = page.getByRole('button', { name: 'Retry' })
  // With the keyboard: Safari does not focus a button on a click.
  await retry.press('Enter')
  await expect(alert).toContainText('does not answer')
  await expect(retry).toBeFocused()
  await expect(page.locator('litro-outlet > *')).toHaveCount(1)

  await page.unroute('**/api/health')
  await context.setOffline(false)
  await retry.click()
  await expect(page.locator('litro-outlet > page-settings:not([hidden])')).toBeVisible()
  await expect(alert).toHaveCount(0)
  await expect(page).toHaveTitle('Settings · Caribou')
})

test('back online, the message stops saying offline and waits for Retry, which works when the browser still says offline', async ({ page, context }) => {
  await page.goto('/about')
  await settled(page)
  await context.setOffline(true)
  await nav(page, 'Settings').click()
  const alert = page.getByRole('alert').filter({ hasText: 'This page could not load' })
  await expect(alert).toContainText('You are offline')
  await context.setOffline(false)
  await expect(alert).not.toContainText('offline')
  await expect(alert).toBeVisible()

  // Some systems report offline while the network works.
  await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { get: () => false }))
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.locator('litro-outlet > page-settings:not([hidden])')).toBeVisible()
  await expect(alert).toHaveCount(0)
})

test('offline, Back from the message shows the page the reader left', async ({ page, context }) => {
  await page.goto('/about')
  await settled(page)
  // Playwright's offline Firefox answers a fetch with an empty 200, where a
  // real one fails it. So fail the page's data request here.
  await page.route('**/about', (route) => route.abort())
  await context.setOffline(true)
  await nav(page, 'Settings').click()
  await expect(page.getByText('This page could not load')).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/about$/)
  await expect(page).toHaveTitle('About · Caribou')
  await expect(page.locator('litro-outlet > page-about:not([hidden])')).toBeVisible()
  await expect(page.getByText('This page could not load')).toHaveCount(0)
})

test('on a full load the page from the server stays when its code cannot load', async ({ page }) => {
  let blocked = 0
  await page.route(/\/_litro\/assets\/about-[\w-]+\.js$/, (route) => {
    blocked++
    return route.fulfill({ status: 404, body: 'not found' })
  })
  let documents = 0
  page.on('response', (response) => { if (new URL(response.url()).pathname === '/about') documents++ })
  await page.goto('/about')
  // The first failure loads the page once more (the stale-build recovery).
  // After the second one the page stays.
  await expect.poll(() => documents).toBe(2)
  // WebKit takes the second 404 from its memory, without a request.
  expect(blocked).toBeGreaterThan(0)
  await page.locator('body > caribou-update-notice').waitFor({ state: 'attached' })
  await page.waitForTimeout(500)
  expect(documents).toBe(2)
  expect(await page.evaluate(() => customElements.get('page-about') === undefined)).toBe(true)
  await expect(page.getByRole('heading', { name: 'About' })).toBeVisible()
  await expect(page.getByText('This page could not load')).toHaveCount(0)
})

// The message is in the app's first chunk. It must not bring the shell along:
// that made every page start slower, and changed the order in which the
// server's page came alive.
test('from a page without the app shell, the message works, and has not loaded the shell', async ({ page, context }) => {
  await page.goto('/blog')
  await settled(page)
  const shell = () => page.evaluate(() => customElements.get('caribou-app-shell') !== undefined)
  expect(await shell()).toBe(false)
  await context.setOffline(true)
  // A move inside the app, without a link that this page may not have.
  await page.evaluate(() => {
    history.pushState(null, '', '/about')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await expect(page.getByRole('alert')).toContainText('This page could not load')
  expect(await shell()).toBe(false)
  await context.setOffline(false)
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Retry' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('litro-outlet > page-about:not([hidden])')).toBeVisible()
})
