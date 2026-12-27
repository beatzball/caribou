import { expect, test, type Page } from '@playwright/test'

// On a full page load the router keeps the server's page. For a move to
// another page it builds the next element beside the old one, lets it render
// while it carries `hidden`, then swaps the two. `hidden` hides an element
// only while no author rule sets its `display` — and every page sets
// `:host { display: block }`. Without the document rule in
// `server/lib/base-head.ts` the "hidden" page is laid out under the first
// one: a one-frame flash of a doubled page, and two of everything for a
// locator that runs in that frame.
const ROUTES = ['/', '/about']

interface SwapReport {
  // Computed `display` of each element the router added with `hidden`,
  // read while it still had the attribute.
  hiddenPages: { tag: string; display: string }[]
  // On each animation frame: how many pages in the outlet are in the layout.
  laidOutPerFrame: number[]
}

for (const route of ROUTES) {
  test(`${route} shows one page while it starts, and while the next page is made`, async ({ page }) => {
    await page.addInitScript(() => {
      // `interactive` = the document is parsed and no module script has run.
      document.addEventListener('readystatechange', () => {
        if (document.readyState !== 'interactive') return
        const outlet = document.querySelector('litro-outlet')
        const report: SwapReport = { hiddenPages: [], laidOutPerFrame: [] }
        ;(window as unknown as { __swapReport: SwapReport }).__swapReport = report
        if (!outlet) return

        // The callback runs in the microtask after the append, long before
        // the swap (the router first waits for a render and a frame).
        new MutationObserver((records) => {
          for (const record of records) {
            for (const node of record.addedNodes) {
              if (node instanceof HTMLElement && node.hasAttribute('hidden')) {
                report.hiddenPages.push({ tag: node.localName, display: getComputedStyle(node).display })
              }
            }
          }
        }).observe(outlet, { childList: true })

        const sample = () => {
          let laidOut = 0
          for (const child of outlet.children) {
            if (getComputedStyle(child).display !== 'none' && child.getBoundingClientRect().height > 0) laidOut++
          }
          report.laidOutPerFrame.push(laidOut)
          requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      })
    })

    await page.goto(route)
    await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
    const report = () => page.evaluate(() => (window as unknown as { __swapReport: SwapReport }).__swapReport)
    expect((await report()).hiddenPages).toEqual([])

    await page.locator('litro-outlet > * a[href="/privacy"]').filter({ visible: true }).first().click()
    await expect(page.locator('litro-outlet > page-privacy:not([hidden])')).toBeVisible()
    // Two more frames after the swap.
    await page.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    }))

    const { hiddenPages, laidOutPerFrame } = await report()
    // The router added exactly one page, hidden, and it really was hidden.
    expect(hiddenPages).toEqual([{ tag: 'page-privacy', display: 'none' }])
    // On every frame — before, during and after the swap — one page shows.
    expect(laidOutPerFrame.length).toBeGreaterThan(2)
    expect([...new Set(laidOutPerFrame)]).toEqual([1])
  })
}

// A browser clicks only when the press and the release land on one element.
// A swap between the two made no click (#270). On a full load there is no
// swap now, and each other swap waits while a pointer or Space is down.
const ABOUT_CHUNK = /\/_litro\/assets\/about-[\w-]+\.js$/

// Opens /about with its page chunk held, so the router cannot build its page
// until `release`. With `beforeApp`, the app's entry is held as well, so
// nothing of the app has run when this returns.
async function openAboutHeld(page: Page, { beforeApp }: { beforeApp: boolean }) {
  let release!: () => void
  const held = new Promise<void>((r) => { release = r })
  await page.route(ABOUT_CHUNK, async (route) => {
    await held
    await route.continue()
  })
  if (beforeApp) {
    await page.route((u) => u.pathname === '/_litro/app.js', async (route) => {
      await held
      await route.continue()
    })
    // DOMContentLoaded waits for the app's entry.
    await page.goto('/about', { waitUntil: 'commit' })
  } else {
    await page.goto('/about')
    // The app appends the live region last when it starts.
    await page.locator('body > caribou-update-notice').waitFor({ state: 'attached' })
  }
  return release
}

// Waits until the page is live, plus two frames: a router that put its own
// page in place of the server's has done so by then.
async function routerPageRendered(page: Page) {
  await page.waitForFunction(() => {
    const el = document.querySelector('litro-outlet > page-about[hidden], litro-outlet[data-litro-settled] > page-about')
    return (el?.shadowRoot?.childElementCount ?? 0) > 0
  })
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  }))
}

for (const beforeApp of [true, false]) {
  const when = beforeApp ? 'before the app runs' : 'after the app runs'
  test(`a press on the server page ${when}, released after the router page is ready, follows the link`, async ({ page }) => {
    const release = await openAboutHeld(page, { beforeApp })
    const link = page.locator('litro-outlet > page-about:not([hidden]) a[href="/privacy"]').filter({ visible: true }).first()
    const box = (await link.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    release()
    await routerPageRendered(page)
    await page.mouse.up()
    await expect(page).toHaveURL(/\/privacy$/)
    await expect(page.locator('litro-outlet[data-litro-settled] > page-privacy')).toBeAttached()
  })
}

test('a press that does not end does not hold the start of the page', async ({ page }) => {
  const release = await openAboutHeld(page, { beforeApp: true })
  // Empty space beside the page, not a link or a button.
  const viewport = page.viewportSize()!
  await page.mouse.move(viewport.width - 4, viewport.height - 4)
  await page.mouse.down()
  release()
  await routerPageRendered(page)
  await expect(page.locator('litro-outlet')).toHaveAttribute('data-litro-settled', '', { timeout: 5_000 })
  await expect(page).toHaveURL(/\/about$/)
  await page.mouse.up()
})

test('a press on the old page, released after the next page is ready, follows the link', async ({ page }) => {
  await page.goto('/about')
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  let release!: () => void
  const held = new Promise<void>((r) => { release = r })
  await page.route(/\/_litro\/assets\/privacy-[\w-]+\.js$/, async (route) => { await held; await route.continue() })
  const link = (href: string) => page.locator(`litro-outlet > page-about a[href="${href}"]`).filter({ visible: true }).first()
  await link('/privacy').click()
  await expect(page).toHaveURL(/\/privacy$/)

  const box = (await link('/settings').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  release()
  // The next page has rendered, and two frames have passed.
  await page.waitForFunction(() => (document.querySelector('litro-outlet > page-privacy')?.shadowRoot?.childElementCount ?? 0) > 0)
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  }))
  await page.mouse.up()
  await expect(page).toHaveURL(/\/settings$/)
  await expect(page.locator('litro-outlet > page-settings')).toBeVisible()
  await expect(page.locator('litro-outlet > *')).toHaveCount(1)
})

test('Space held on a button of the server page while the page starts still clicks it', async ({ page }) => {
  const release = await openAboutHeld(page, { beforeApp: false })
  await page.evaluate(() => {
    const button = document.createElement('button')
    button.id = 'probe'
    button.textContent = 'Probe'
    button.addEventListener('click', () => { document.body.dataset.clicked = 'yes' })
    document.querySelector('litro-outlet > page-about')!.shadowRoot!.append(button)
    button.focus()
  })
  await page.keyboard.down('Space')
  release()
  await routerPageRendered(page)
  await page.keyboard.up('Space')
  await expect(page.locator('body')).toHaveAttribute('data-clicked', 'yes')
  await expect(page.locator('litro-outlet')).toHaveAttribute('data-litro-settled', '')
  // The same page: the router put no other in its place.
  await expect(page.locator('#probe')).toHaveCount(1)
})
