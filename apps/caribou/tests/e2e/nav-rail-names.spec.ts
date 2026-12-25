import { expect, test } from '@playwright/test'

// Below desktop the rail shows icons only, and the icons are aria-hidden, so
// each control's name comes from its clipped label. A label hidden with
// display: none would leave every control in the rail without a name.
for (const { width, layout } of [
  { width: 1280, layout: 'desktop' },
  { width: 900, layout: 'medium' },
  { width: 500, layout: 'mobile' },
]) {
  test(`every nav rail control has a name at ${layout} width`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/local')
    await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
    const rail = page.locator('page-local caribou-nav-rail')
    // Show the signed-in controls without a session: the rail toggles these
    // attributes only when the session signal changes.
    await rail.evaluate((el) => {
      document.documentElement.setAttribute('data-network', 'mastodon')
      el.removeAttribute('signed-out')
      el.setAttribute('can-compose', '')
    })

    // The aria snapshot, not getByRole: every item the phone moves into
    // More is in the DOM twice, and getByRole also finds the copy slotted
    // into the closed menu, which is not in the accessibility tree.
    const tree = await rail.ariaSnapshot()
    const inBar = layout === 'mobile'
      ? ['Home', 'Local', 'Notifications', 'Profile']
      : ['Home', 'Local', 'Notifications', 'Public', 'Bookmarks', 'Settings', 'Profile']
    for (const name of inBar) expect(tree).toContain(`link "${name}"`)
    expect(tree).toContain('button "New post"')
    if (layout !== 'mobile') {
      // Sign out is in the account menu, closed until it is opened.
      expect(tree).toContain('button "Accounts Mastodon"')
      await rail.getByRole('button', { name: 'Accounts Mastodon', exact: true }).click()
      await expect(rail.locator('caribou-menu.account').getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()
      return
    }
    // Before More opens, its items are nowhere in the tree.
    expect(tree).toContain('button "More"')
    expect(tree).not.toContain('Accounts')
    for (const name of ['link "Public"', 'link "Bookmarks"', 'link "Settings"', 'link "Add account"', 'button "Sign out"']) {
      expect(tree).not.toContain(name)
    }
    await rail.getByRole('button', { name: 'More', exact: true }).click()
    for (const name of ['Public', 'Bookmarks', 'Settings']) {
      await expect(rail.getByRole('link', { name, exact: true })).toBeVisible()
    }
    await expect(rail.locator('caribou-menu.more').getByRole('link', { name: 'Add account', exact: true })).toBeVisible()
    await expect(rail.locator('caribou-menu.more').getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()
  })
}
