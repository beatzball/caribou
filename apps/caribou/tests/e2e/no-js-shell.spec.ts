import { expect, test } from '@playwright/test'

// With JavaScript off, the declarative shadow roots are all the browser gets.
// Everything a visitor needs to read or follow must already be in them.
test.use({ javaScriptEnabled: false })

test('landing page shows the heading and the sign-in form', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mastodon and Bluesky, read in one place.')
  await expect(page.getByText('New posts wait until you ask for them.')).toBeVisible()
  await expect(page.getByLabel('Sign in with your handle or server')).toBeVisible()
  await expect(page.getByText('To sign in, turn on JavaScript.')).toBeVisible()
  await expect(page.locator('caribou-signin-form #go')).toBeHidden()
  // Enter still sends the form: what the reader typed must not be in the address.
  await page.getByLabel('Sign in with your handle or server').fill('@alice@example.social')
  await Promise.all([page.waitForEvent('load'), page.keyboard.press('Enter')])
  expect(page.url()).not.toMatch(/alice|example|account/)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('privacy page shows its text inside the shell, with real links', async ({ page }) => {
  await page.goto('/privacy')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy')
  await expect(page.getByText(/does not count\s+visits/)).toBeVisible()
  await expect(page.getByText(/Some things stay.+Bluesky, a short list/s)).toBeVisible()
  await expect(page.getByText(/sends the\s+first link to Bluesky/)).toBeVisible()
  await expect(page.getByText(/list of authorized apps/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'ask a question on GitHub' }))
    .toHaveAttribute('href', 'https://github.com/beatzball/caribou/issues')

  const nav = page.getByRole('navigation', { name: 'Primary' })
  for (const [name, href] of [['Home', '/home'], ['Local', '/local'], ['Notifications', '/notifications'], ['Public', '/public'], ['Bookmarks', '/bookmarks'], ['Settings', '/settings'], ['Profile', '/@me']] as const) {
    await expect(nav.getByRole('link', { name })).toHaveAttribute('href', href)
  }
  // The account menu opens without JavaScript (a native popover) and holds
  // the sign-out form; the More menu, hidden at this width, holds a second.
  await nav.getByRole('button', { name: 'Accounts', exact: true }).click()
  await expect(nav.locator('caribou-menu.account form[action="/api/signout"][method="post"] button[type="submit"]')).toBeVisible()
})

test('the front page has its footer links', async ({ page }) => {
  await page.goto('/')
  const foot = page.getByRole('contentinfo')
  await expect(foot.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy')
  await expect(foot.getByRole('link', { name: 'About' })).toHaveAttribute('href', '/about')
})

test('a shell link is followed as a full page load', async ({ page }) => {
  await page.goto('/privacy')
  await page.locator('caribou-nav-rail').getByRole('link', { name: 'About' }).click()
  await expect(page).toHaveURL(/\/about$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('About')
})

test('blog links work', async ({ page }) => {
  await page.goto('/blog')
  await page.getByRole('link', { name: 'Hello World' }).click()
  await expect(page).toHaveURL(/\/blog\/hello-world$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Post: hello-world')
})
