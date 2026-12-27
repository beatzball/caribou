import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// A full page load mounts the page twice; the router swaps the two and then
// marks the outlet. Before that, fill() and click() can land on different
// mounts, so every test that interacts waits for it.
async function gotoSettled(page: Page, path: string) {
  await page.goto(path)
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
}

test('landing page renders the sign-in form', async ({ page }) => {
  await gotoSettled(page, '/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mastodon and Bluesky, read in one place.')
  await expect(page.getByLabel('Sign in with your handle or server')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible()
})

// The server HTML has the whole form, so the first client render matches it.
// The page says where the reader goes next, and asks no server while they type.
test('one field takes both networks, and says where the reader goes', async ({ page, request }) => {
  const html = await (await request.get('/')).text()
  expect(html).toContain('<caribou-signin-form')
  await gotoSettled(page, '/')
  expect(await page.evaluate(() => localStorage.length)).toBe(0)
  await expect(page.getByText('New posts wait until you ask for them.')).toBeVisible()
  const asked: string[] = []
  // Not the page's own icon, which Firefox can load late.
  page.on('request', (r) => { if (r.resourceType() === 'fetch' || r.resourceType() === 'xhr') asked.push(r.url()) })
  const field = page.getByLabel('Sign in with your handle or server')
  const button = page.locator('caribou-signin-form #go').getByRole('button')
  const top = (await button.boundingBox())!.y
  await field.pressSequentially('@alice@example.social')
  await expect(page.getByText('You sign in at example.social.')).toBeVisible()
  await expect(button).toHaveAccessibleName('Continue to example.social')
  await expect(page.locator('caribou-signin-form').getByRole('status'))
    .toHaveText('You sign in at example.social. Caribou does not see your password.')
  await field.fill('alice.bsky.social')
  await expect(page.getByText('You sign in as alice.bsky.social on Bluesky.')).toBeVisible()
  await expect(button).toHaveAccessibleName('Continue to Bluesky')
  expect((await button.boundingBox())!.y).toBe(top)
  expect(asked).toEqual([])
})

test('a name that can be both is checked once, on Continue; when that does not tell, the page asks', async ({ page }) => {
  const checks: unknown[] = []
  await page.route('**/api/signin/check', (route) => {
    checks.push(route.request().postDataJSON())
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"mastodon":true,"bluesky":true}' })
  })
  let posted: unknown
  await page.route('**/api/signin/start', (route) => {
    posted = route.request().postDataJSON()
    return route.fulfill({ status: 502, contentType: 'application/json', body: '{}' })
  })
  await gotoSettled(page, '/')
  await page.getByLabel('Sign in with your handle or server').fill('example.social')
  await page.keyboard.press('Enter')
  const choice = page.getByRole('group', { name: 'What is example.social?' })
  await expect(choice.getByRole('button', { name: 'My Bluesky handle' })).toBeVisible()
  await expect(choice.getByRole('button', { name: 'My Mastodon server' })).toBeFocused()
  expect(posted).toBeUndefined()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Continue to example.social' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toContainText('Could not reach example.social.')
  expect(checks).toEqual([{ name: 'example.social' }])
  expect(posted).toEqual({ server: 'example.social' })
})

// The server's page stays, so what the reader types before the router is done
// stays too, and so does the focus (#169).
test('a handle typed while the page starts is kept, in the same field', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>((r) => { release = r })
  // The page's own script: the app runs, the page is not live yet.
  await page.route(/\/_litro\/assets\/pages-[\w-]+\.js$|\/_litro\/assets\/index-[\w-]+\.js$/, async (route) => { await held; await route.continue() })
  // Not until `load`: Safari counts the script that waits.
  await page.goto('/', { waitUntil: 'commit' })
  await page.locator('body > caribou-update-notice').waitFor({ state: 'attached' })
  await expect(page.locator('litro-outlet[data-litro-settled]')).toHaveCount(0)
  const field = page.getByLabel('Sign in with your handle or server')
  await field.focus()
  const before = await field.elementHandle()
  await page.keyboard.type('@alice.example.com')
  release()
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await expect(page.locator('litro-outlet > *')).toHaveCount(1)
  await expect(field).toHaveValue('@alice.example.com')
  await expect(field).toBeFocused()
  expect(await field.evaluate((el, old) => el === old, before)).toBe(true)
})

// On a phone the focus opens the keyboard over the page.
test('back on the front page, the field does not take the focus it had before', async ({ page }) => {
  await page.goto('/')
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  const field = page.getByLabel('Sign in with your handle or server')
  await field.focus()
  await page.locator('litro-outlet > page-index a[href="/about"]').filter({ visible: true }).first().click()
  await expect(page.locator('litro-outlet > page-about:not([hidden])')).toBeVisible()
  await expect(page.locator('litro-outlet > *')).toHaveCount(1)
  await page.goBack()
  await expect(page.locator('litro-outlet > page-index:not([hidden])')).toBeVisible()
  await expect(page.locator('litro-outlet > *')).toHaveCount(1)
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
  await expect(field).not.toBeFocused()
})

// As `hydration-bootstrap.spec.ts`, for the landing: the
// server's page hydrated in place, with one copy of each part.
test('the landing hydrates in place', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.addInitScript(() => {
    const deep = (root: ParentNode, selector: string, out: Element[] = []): Element[] => {
      out.push(...root.querySelectorAll(selector))
      for (const el of root.querySelectorAll('*')) {
        if (el.shadowRoot) deep(el.shadowRoot, selector, out)
      }
      return out
    }
    document.addEventListener('readystatechange', () => {
      if (document.readyState !== 'interactive') return
      const outlet = document.querySelector('litro-outlet')
      const serverPage = outlet?.firstElementChild
      if (!outlet || !serverPage?.shadowRoot) return
      const serverMain = deep(serverPage.shadowRoot, 'main')[0]
      const serverInput = deep(serverPage.shadowRoot, 'input')[0]
      new MutationObserver(() => {
        if (outlet.firstElementChild !== serverPage) return
        const root = serverPage.shadowRoot!
        const mains = deep(root, 'main')
        const inputs = deep(root, 'input')
        ;(window as unknown as { __atSettle: unknown }).__atSettle = {
          mains: mains.length,
          forms: deep(root, 'form').length,
          inputs: inputs.length,
          mainIsServerNode: mains[0] === serverMain,
          inputIsServerNode: inputs[0] === serverInput,
          deferred: deep(root, '[defer-hydration]').map((el) => el.localName),
        }
      }).observe(outlet, { attributeFilter: ['data-litro-settled'] })
    })
  })
  await page.goto('/')
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  expect(await page.evaluate(() => (window as unknown as { __atSettle?: unknown }).__atSettle)).toEqual({
    mains: 1, forms: 1, inputs: 1,
    mainIsServerNode: true, inputIsServerNode: true, deferred: [],
  })
  expect(errors).toEqual([])
})

test('landing page shows error banner on ?error=denied and clears the param', async ({ page }) => {
  // Both mounts show the banner until the router's swap, so wait for one.
  await gotoSettled(page, '/?error=denied')
  await expect(page.getByRole('alert')).toHaveCount(1)
  await expect(page.getByRole('alert')).toContainText(/sign-in was cancelled/i)
  await expect.poll(() => page.url()).not.toContain('error=')
  // The banner outlives the URL clean-up.
  await expect(page.getByRole('alert')).toContainText(/sign-in was cancelled/i)
})

test('landing page shows the session-expired banner from sessionStorage, once', async ({ page }) => {
  await gotoSettled(page, '/')
  await expect(page.getByRole('alert')).toHaveCount(0)

  await page.evaluate(() => sessionStorage.setItem('caribou.error', 'unauthorized'))
  await gotoSettled(page, '/')
  await expect(page.getByRole('alert')).toContainText(/your session expired/i)
  expect(await page.evaluate(() => sessionStorage.getItem('caribou.error'))).toBeNull()

  await gotoSettled(page, '/')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('submitting the form POSTs /api/signin/start and follows the redirect', async ({ page }) => {
  let posted: unknown
  await page.route('**/api/signin/start', (route) => {
    posted = route.request().postDataJSON()
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ authorizeUrl: 'https://example.test/oauth/authorize?mock' }),
    })
  })
  // Intercept the eventual navigation to the fake instance to avoid leaving the site.
  await page.route('https://example.test/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<p>authorize page</p>' }),
  )
  await gotoSettled(page, '/')
  await page.getByLabel('Sign in with your handle or server').fill('@alice@example.social')
  await page.getByRole('button', { name: /^Continue to/ }).click()
  await page.waitForURL(/example\.test/)
  expect(page.url()).toContain('https://example.test/oauth/authorize?mock')
  expect(posted).toEqual({ server: 'example.social' })
})

// The form has no native submit button, so Enter relies on implicit
// submission of a form with a single text field.
test('Enter in the field submits the form', async ({ page }) => {
  let posted: unknown
  await page.route('**/api/signin/start', (route) => {
    posted = route.request().postDataJSON()
    return route.fulfill({ status: 502, contentType: 'application/json', body: '{}' })
  })
  await gotoSettled(page, '/')
  await page.getByLabel('Sign in with your handle or server').fill('@alice@example.social')
  await page.getByLabel('Sign in with your handle or server').press('Enter')
  await expect(page.getByRole('alert')).toHaveText(
    'Could not reach example.social. Check the spelling, or type the name of your server.',
  )
  expect(posted).toEqual({ server: 'example.social' })
})

test('the form shows "Connecting…" and marks the button busy while it waits', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>((r) => { release = r })
  await page.route('**/api/signin/start', async (route) => {
    await held
    await route.fulfill({ status: 502, contentType: 'application/json', body: '{}' })
  })
  await gotoSettled(page, '/')
  await page.getByLabel('Sign in with your handle or server').fill('@alice@example.social')
  await page.getByRole('button', { name: /^Continue to/ }).click()

  // The role, the name and the busy state are on the inner button. `loading` keeps it focusable: aria-disabled, not disabled.
  const button = page.locator('caribou-signin-form #go').getByRole('button')
  await expect(button).toHaveAccessibleName('Connecting…')
  await expect(button).toBeDisabled()
  await expect(button).toHaveAttribute('aria-busy', 'true')
  // Safari does not focus a button on a click, so not by the click.
  await button.focus()
  await expect(button).toBeFocused()

  release()
  await expect(button).toHaveAccessibleName('Continue to example.social')
  await expect(button).toBeEnabled()
})

test('a slow start never moves the reader after new text; the next one does', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>((r) => { release = r })
  await page.route('**/api/signin/start', async (route) => {
    const { server } = route.request().postDataJSON() as { server: string }
    if (server === 'slow.example') await held
    // The page may have stopped this request already.
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ authorizeUrl: `https://${server}/authorize` }) }).catch(() => {})
  })
  const visited: string[] = []
  await page.route(/^https:\/\/(slow|fast)\.example\//, (route) => {
    visited.push(route.request().url())
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>authorize page</p>' })
  })
  await gotoSettled(page, '/')
  const field = page.getByLabel('Sign in with your handle or server')
  await field.fill('@alice@slow.example')
  await field.press('Enter')
  await expect(page.getByRole('button', { name: 'Connecting…' })).toBeVisible()
  await field.fill('@alice@fast.example')
  await expect(page.getByRole('button', { name: 'Continue to fast.example' })).toBeVisible()
  release()
  // Time for the old answer to do harm.
  await page.waitForTimeout(500)
  expect(visited).toEqual([])
  await field.press('Enter')
  await page.waitForURL('https://fast.example/authorize')
  expect(visited).toEqual(['https://fast.example/authorize'])
})

test('the form shows an error and stays on the page when the instance is rejected', async ({ page }) => {
  await page.route('**/api/signin/start', (route) =>
    route.fulfill({ status: 502, contentType: 'application/json', body: '{}' }),
  )
  await gotoSettled(page, '/')
  await page.getByLabel('Sign in with your handle or server').fill('@alice@nope.example')
  await page.getByRole('button', { name: /^Continue to/ }).click()
  await expect(page.getByRole('alert')).toHaveText(
    'Could not reach nope.example. Check the spelling, or type the name of your server.',
  )
  expect(new URL(page.url()).pathname).toBe('/')
})

test('the form shows a network error when the request fails', async ({ page }) => {
  await page.route('**/api/signin/start', (route) => route.abort('failed'))
  await gotoSettled(page, '/')
  await page.getByLabel('Sign in with your handle or server').fill('@alice@example.social')
  await page.getByRole('button', { name: /^Continue to/ }).click()
  await expect(page.getByRole('alert')).toHaveText('Network error — try again.')
})

test('landing page has no a11y violations', async ({ page }) => {
  await gotoSettled(page, '/')
  const results = await new AxeBuilder({ page })
    .disableRules(['landmark-one-main', 'page-has-heading-one'])
    .analyze()
  expect(results.violations).toEqual([])
})

test('health endpoint returns ok with build metadata', async ({ request }) => {
  const res = await request.get('/api/health')
  expect(res.status()).toBe(200)
  const body = await res.json()
  expect(body.status).toBe('ok')
  expect(typeof body.commit).toBe('string')
  expect(body.commit.length).toBeGreaterThan(0)
  expect(typeof body.version).toBe('string')
  expect(body.version.length).toBeGreaterThan(0)
})

test('the front page links to the privacy page, which has no accessibility errors', async ({ page }) => {
  await gotoSettled(page, '/')
  await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy' }).click()
  await expect(page).toHaveURL(/\/privacy$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy')
  await expect(page.getByRole('heading', { level: 2, name: 'Cookies' })).toBeVisible()
  await page.locator('litro-outlet[data-litro-settled] > page-privacy').waitFor()
  expect((await new AxeBuilder({ page }).include('page-privacy').analyze()).violations).toEqual([])
})
