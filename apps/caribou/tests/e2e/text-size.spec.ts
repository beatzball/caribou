import { COMPLETE_PAGE_CSP, completeSigninPage } from '../../server/lib/signin-complete-page.js'
import { expect, test, type Page } from './_fixtures.js'
import { livePage } from './_server-page.js'
import {
  INSTANCE, expectNavItemsFit, expectNoSidewaysScroll, expectPostActionsFit, fieldFontSizes, gotoSettled, openPage,
  signIn, storeTextSize,
} from './_text-size.js'
import { onConsoleError } from './_console.js'

// The text size setting (issue 309): five steps, per device, applied before
// the first paint. The phone layout at the largest step is in
// text-size.mobile.spec.ts.

// Each step's root size, as a share of the browser's own: 13, 15, 17, 21
// and 25px at 16px. The default, `md`, has no attribute.
const RATIO = { xs: 0.8125, sm: 0.9375, md: 1.0625, lg: 1.3125, xl: 1.5625 } as const
const NAMES = ['Smallest', 'Smaller', 'Default', 'Larger', 'Largest']

interface FirstPaint { size: string | null; font: string }

// Records, before any of the app's code runs, `data-text-size` on <html>
// when the parser first reaches <body>, and the root font size on the first
// frame that has a body. Both must already be the stored step: then no
// frame was painted at another size. (The same idea as `watchFirstPaint` in
// settings.spec.ts.)
async function watchFirstPaint(page: Page) {
  await page.addInitScript(() => {
    const seen: FirstPaint = { size: 'unset', font: '' }
    ;(window as unknown as { __firstPaint?: FirstPaint }).__firstPaint = seen
    new MutationObserver((_, obs) => {
      if (!document.body) return
      seen.size = document.documentElement.getAttribute('data-text-size')
      obs.disconnect()
    }).observe(document, { childList: true, subtree: true })
    const frame = () => {
      if (!document.body) { requestAnimationFrame(frame); return }
      seen.font = getComputedStyle(document.documentElement).fontSize
    }
    requestAnimationFrame(frame)
  })
}

// `goto` can return before the first frame; wait for the frame to record it.
async function firstPaint(page: Page): Promise<FirstPaint> {
  const handle = await page.waitForFunction(() => {
    const seen = (window as unknown as { __firstPaint?: FirstPaint }).__firstPaint
    return seen && seen.font !== '' ? seen : null
  })
  return handle.jsonValue() as Promise<FirstPaint>
}

const rootFont = (page: Page) => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))
const attr = (page: Page) => page.evaluate(() => document.documentElement.getAttribute('data-text-size'))

// The root font size of a page with no author styles: the browser's own.
async function browserDefault(page: Page): Promise<number> {
  const blank = await page.context().newPage()
  await blank.setContent('<!doctype html><title>x</title>')
  const size = await rootFont(blank)
  await blank.close()
  return size
}

test('Largest, picked with the keyboard, applies at once and paints from the first frame after a reload', async ({ page }) => {
  await signIn(page)
  await watchFirstPaint(page)
  const errors: string[] = []
  page.on('pageerror', (e) => { errors.push(e.message) })
  await openPage(page, '/settings', 'caribou-settings-appearance')
  const base = await browserDefault(page)
  expect(await rootFont(page)).toBeCloseTo(base * RATIO.md, 1)
  expect(await attr(page)).toBeNull()

  const group = page.getByRole('group', { name: 'Text size' })
  const radios = group.getByRole('radio')
  await expect(radios).toHaveCount(5)
  for (const [i, name] of NAMES.entries()) await expect(radios.nth(i)).toHaveAccessibleName(name)
  await expect(group.getByRole('radio', { name: 'Default' })).toBeChecked()

  // Native radios: focus the checked one, then the arrow keys move and check.
  await group.getByRole('radio', { name: 'Default' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(group.getByRole('radio', { name: 'Larger' })).toBeChecked()
  await expect(group.getByRole('radio', { name: 'Larger' })).toBeFocused()
  await expect.poll(() => attr(page)).toBe('lg')
  expect(await rootFont(page)).toBeCloseTo(base * RATIO.lg, 1)
  await page.keyboard.press('ArrowLeft')
  await expect(group.getByRole('radio', { name: 'Default' })).toBeChecked()
  await expect.poll(() => attr(page)).toBeNull()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(group.getByRole('radio', { name: 'Largest' })).toBeChecked()
  await expect.poll(() => attr(page)).toBe('xl')
  expect(await rootFont(page)).toBeCloseTo(base * RATIO.xl, 1)
  expect(await page.evaluate(() => localStorage.getItem('caribou.textSize'))).toBe('xl')

  await page.reload()
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  const seen = await firstPaint(page)
  expect(seen.size).toBe('xl')
  expect(parseFloat(seen.font)).toBeCloseTo(base * RATIO.xl, 1)
  await expect(page.getByRole('group', { name: 'Text size' }).getByRole('radio', { name: 'Largest' })).toBeChecked()
  expect(errors).toEqual([])
})

// The picker is one row, smallest on the left. Each step shows "Aa" at the
// size it gives the page, in the browser's own size, so the row looks the
// same at every step. The checked step is the one in the accent color.
test('the picker is one row of five "Aa", each at its step\'s size', async ({ page }) => {
  await signIn(page)
  const base = await browserDefault(page)
  for (const size of ['md', 'xl'] as const) {
    await gotoSettled(page, '/about')
    await page.evaluate((s) => { localStorage.setItem('caribou.textSize', s) }, size)
    await openPage(page, '/settings', 'caribou-settings-appearance')
    const steps = await livePage(page).locator('caribou-settings-appearance').evaluate((host) =>
      [...host.shadowRoot!.querySelectorAll<HTMLElement>('.step')].map((step) => {
        const box = step.getBoundingClientRect()
        const aa = step.querySelector<HTMLElement>('.aa')!
        const face = step.querySelector<HTMLElement>('.face')!
        // An empty inline-block sits on the baseline of its line.
        const probe = document.createElement('span')
        probe.style.display = 'inline-block'
        aa.append(probe)
        const baseline = Math.round(probe.getBoundingClientRect().bottom)
        probe.remove()
        return {
          top: Math.round(box.top), left: box.left, right: box.right, height: box.height,
          aa: parseFloat(getComputedStyle(aa).fontSize), baseline,
          checked: step.querySelector('input')!.checked,
          bg: getComputedStyle(face).backgroundColor,
        }
      }))
    expect(steps).toHaveLength(5)
    expect(new Set(steps.map((s) => s.top)).size, 'one row').toBe(1)
    expect(new Set(steps.map((s) => s.baseline)).size, 'one baseline').toBe(1)
    for (let i = 1; i < 5; i++) expect(steps[i]!.left).toBeGreaterThan(steps[i - 1]!.right)
    expect(steps.map((s) => s.aa)).toEqual(Object.values(RATIO).map((r) => base * r))
    for (const s of steps) expect(s.height).toBeGreaterThanOrEqual(44)
    expect(steps.map((s) => s.checked)).toEqual(['xs', 'sm', 'md', 'lg', 'xl'].map((id) => id === size))
    const checked = steps.find((s) => s.checked)!
    expect(steps.filter((s) => s.bg === checked.bg)).toHaveLength(1)
    await expect(livePage(page).locator('caribou-settings-appearance .step-name'))
      .toHaveText(NAMES[['xs', 'sm', 'md', 'lg', 'xl'].indexOf(size)]!)
  }
})

test('the default step is 106.25% of the browser size, with no attribute', async ({ page }) => {
  const base = await browserDefault(page)
  await gotoSettled(page, '/about')
  expect(await attr(page)).toBeNull()
  expect(await rootFont(page)).toBeCloseTo(base * RATIO.md, 1)

  await page.evaluate(() => { localStorage.setItem('caribou.textSize', 'md') })
  await page.reload()
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  expect(await attr(page)).toBeNull()
  expect(await rootFont(page)).toBeCloseTo(base * RATIO.md, 1)
})

// Without JavaScript the head script does not run: the page is the default
// step, from tokens.css alone.
test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })
  test('the page is the default step', async ({ page }) => {
    const base = await browserDefault(page)
    await page.goto('/about')
    expect(await rootFont(page)).toBeCloseTo(base * RATIO.md, 1)
  })
})

test('each step scales the root by its percentage, signed out too', async ({ page }) => {
  const base = await browserDefault(page)
  for (const [size, ratio] of [['xs', RATIO.xs], ['sm', RATIO.sm], ['lg', RATIO.lg], ['xl', RATIO.xl]] as const) {
    await page.goto('/about')
    // WebKit can fail a reload that starts while the page is still loading
    // the app ("Frame load interrupted").
    await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
    await page.evaluate((s) => { localStorage.setItem('caribou.textSize', s) }, size)
    await page.reload()
    await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
    expect(await attr(page)).toBe(size)
    expect(await rootFont(page)).toBeCloseTo(base * ratio, 1)
  }
})

test('another open tab follows a change', async ({ page, context }) => {
  await signIn(page)
  await openPage(page, '/settings', 'caribou-settings-appearance')
  const other = await context.newPage()
  await other.goto('/about')
  await other.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  expect(await attr(other)).toBeNull()

  await page.getByRole('group', { name: 'Text size' }).getByRole('radio', { name: 'Smaller' }).check()
  await expect.poll(() => attr(other)).toBe('sm')
  await page.getByRole('group', { name: 'Text size' }).getByRole('radio', { name: 'Default' }).check()
  await expect.poll(() => attr(other)).toBeNull()
})

test('pages outside the app shell paint the stored size too', async ({ page }) => {
  const base = await browserDefault(page)
  await storeTextSize(page, 'xl')
  await watchFirstPaint(page)

  const notFound = await page.goto('/no-such-page')
  expect(notFound?.status()).toBe(404)
  expect(await firstPaint(page)).toEqual({ size: 'xl', font: `${base * RATIO.xl}px` })

  await page.goto('/signin/done')
  expect(await firstPaint(page)).toEqual({ size: 'xl', font: `${base * RATIO.xl}px` })

  // The sign-in completion page, under its own strict CSP: the text size
  // script runs by its hash.
  const errors: string[] = []
  onConsoleError(page, (m) => { errors.push(m.text()) })
  const origin = new URL(page.url()).origin
  await page.route(`${origin}/api/signin/callback?code=E2E-OK**`, (route) => route.fulfill({
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': COMPLETE_PAGE_CSP },
    body: completeSigninPage({ token: '', server: INSTANCE, userKey: `alice@${INSTANCE}`, vapidKey: '' }),
  }))
  await page.goto('/api/signin/callback?code=E2E-OK&state=S')
  await expect(page.getByText('Something went wrong completing sign-in.')).toBeVisible()
  expect(await firstPaint(page)).toEqual({ size: 'xl', font: `${base * RATIO.xl}px` })
  expect(errors.filter((e) => /Content Security Policy/i.test(e))).toEqual([])
})

test('a refused save puts the text size back and says so', async ({ page }) => {
  await signIn(page)
  await openPage(page, '/settings', 'caribou-settings-appearance')
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') }
  })
  const group = page.getByRole('group', { name: 'Text size' })
  await group.getByRole('radio', { name: 'Largest' }).click()
  await expect(page.getByRole('region', { name: 'Appearance' }).getByRole('status')).toHaveText(/Not saved/)
  await expect(group.getByRole('radio', { name: 'Default' })).toBeChecked()
  expect(await attr(page)).toBeNull()
})

// The right rail's search field is only on wide screens; the phone spec
// checks the others. iOS zooms into a focused field under 16px.
test('at Smallest the search fields stay 16px; at Default they are the root size', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await signIn(page)
  const base = await browserDefault(page)
  for (const [size, check] of [
    ['xs', (px: number) => expect(px).toBeGreaterThanOrEqual(16)],
    ['md', (px: number) => expect(px).toBeCloseTo(base * RATIO.md, 1)],
  ] as const) {
    await gotoSettled(page, '/about')
    await page.evaluate((s) => { localStorage.setItem('caribou.textSize', s) }, size)
    await openPage(page, '/search?q=bob', 'caribou-search')
    if (size === 'md') await expect(page.locator('html')).not.toHaveAttribute('data-text-size')
    else await expect(page.locator('html')).toHaveAttribute('data-text-size', size)
    const fields = await fieldFontSizes(page)
    expect(fields.map((f) => f.field)).toEqual(expect.arrayContaining(['caribou-search search-q', 'caribou-right-rail rail-search']))
    for (const { size: px } of fields) check(px)
  }
})

// The account menu opens below its button at the top of the rail. On a
// wide window the button shows the name and handle, so it grows with the
// text, and the menu's place must grow with it.
for (const [width, size] of [[1280, 'md'], [1280, 'xl'], [768, 'xl']] as const) {
  test(`at ${width}px wide and ${size}, the account menu opens below its button`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await storeTextSize(page, size)
    await signIn(page)
    await openPage(page, '/home', 'caribou-status-card')
    const menu = livePage(page).locator('caribou-nav-rail caribou-menu.account')
    await menu.locator('.trigger').click()
    const panel = menu.locator('.panel')
    await expect(panel).toBeVisible()
    const button = (await menu.locator('.trigger').boundingBox())!
    const box = (await panel.boundingBox())!
    expect(box.y, 'the menu starts below the button').toBeGreaterThanOrEqual(button.y + button.height)
    expect(box.y - (button.y + button.height), 'and close to it').toBeLessThanOrEqual(16)
  })
}

// Desktop and tablet widths at the largest step: the rail's labels, the
// right rail and the timeline still fit.
for (const width of [768, 1024, 1280]) {
  test(`at ${width}px wide, the largest step fits`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await storeTextSize(page, 'xl')
    await signIn(page)
    for (const path of ['/home', '/settings']) {
      await openPage(page, path, path === '/home' ? 'caribou-status-card' : 'caribou-settings-appearance')
      expect(await attr(page)).toBe('xl')
      await expectNoSidewaysScroll(page, `${path} at ${width}px`)
      await expectNavItemsFit(page)
      if (path === '/home') await expectPostActionsFit(page)
    }
  })
}
