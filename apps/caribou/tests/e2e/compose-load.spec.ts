import { expect, test, type Page } from './_fixtures.js'
import { BOB, homeWith, signIn, status } from './_moderation.js'

// The compose dialog's code loads on first use (`components/_composer.ts`).
const CHUNK = /\/_litro\/assets\/caribou-compose-dialog-[\w-]+\.js$/

function countChunk(page: Page): () => number {
  let n = 0
  page.on('request', (req) => { if (CHUNK.test(req.url())) n++ })
  return () => n
}

const defined = (page: Page) => page.evaluate(() => !!customElements.get('caribou-compose-dialog'))

// Keeps each idle callback until `runIdle`. WebKit has none of its own; the
// app uses this one there too.
async function holdIdle(page: Page) {
  await page.addInitScript(() => {
    const held: (() => void)[] = []
    Object.assign(window, {
      requestIdleCallback: (run: () => void) => held.push(run),
      __idle: held,
    })
  })
}
const idleCount = (page: Page) => page.evaluate(() => (window as unknown as { __idle: unknown[] }).__idle.length)
const runIdle = (page: Page) => page.evaluate(() => {
  for (const run of (window as unknown as { __idle: (() => void)[] }).__idle.splice(0)) run()
})

test('a signed-out reader never downloads it', async ({ page }) => {
  await holdIdle(page)
  const loads = countChunk(page)
  await page.goto('/about')
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await page.waitForLoadState('networkidle')
  await page.keyboard.press('n')
  await runIdle(page)
  await page.waitForTimeout(500)
  expect(loads()).toBe(0)
  expect(await defined(page)).toBe(false)
})

test('a signed-in reader gets it when the page is idle, and not before', async ({ page }) => {
  await holdIdle(page)
  const loads = countChunk(page)
  await signIn(page)
  await homeWith(page, [status('s1', BOB)])
  await expect.poll(() => idleCount(page)).toBe(1)
  await page.waitForLoadState('networkidle')
  expect(loads()).toBe(0)
  expect(await defined(page)).toBe(false)
  await runIdle(page)
  await expect.poll(() => defined(page)).toBe(true)
  expect(loads()).toBe(1)
})

test('a press before it has loaded opens the dialog once it has, with focus in the text', async ({ page }) => {
  let release!: () => void
  const held = new Promise<void>((r) => { release = r })
  await page.route(CHUNK, async (route) => { await held; await route.continue() })
  await signIn(page)
  await homeWith(page, [status('s1', BOB)])
  await page.getByRole('button', { name: 'New post' }).click()
  const dialog = page.getByRole('dialog', { name: 'New post' })
  await expect(dialog).toHaveCount(0)
  release()
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('textbox', { name: 'Post text' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('button', { name: 'New post' })).toBeFocused()
})

test('a background load that fails leaves the page alone', async ({ page }) => {
  let failed!: () => void
  const asked = new Promise<void>((r) => { failed = r })
  await page.route(CHUNK, async (route) => {
    await route.fulfill({ status: 404, body: 'not found' })
    failed()
  })
  let documents = 0
  page.on('request', (req) => { if (req.isNavigationRequest()) documents++ })
  await signIn(page)
  await homeWith(page, [status('s1', BOB)])
  await asked
  await page.waitForTimeout(500)
  expect(documents).toBe(1)
})

test('offline, a press says that the composer could not open', async ({ page, context }) => {
  await page.route(CHUNK, (route) => route.abort())
  await signIn(page)
  await homeWith(page, [status('s1', BOB)])
  await context.setOffline(true)
  await page.getByRole('button', { name: 'New post' }).click()
  await expect(page.getByText('Could not open the composer.')).toBeVisible()
})
