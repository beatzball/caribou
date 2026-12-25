import { expect, test, type Page } from './_fixtures.js'

// The scene on `/` (app README, "The front page", rule 6).

// Higher than the scene with any font. For an element that does not fit,
// Playwright makes the window bigger for the screenshot. The browser then
// draws some edges anew, one or two color steps off, with nothing moving.
test.use({ viewport: { width: 1280, height: 1000 } })

// The night: its lights and stars are drawn only then. The last test takes both.
test.use({ colorScheme: 'dark' })

const settled = (page: Page) => page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
async function gotoSettled(page: Page, path: string) {
  await page.goto(path)
  await settled(page)
}
async function reloadSettled(page: Page) {
  await page.reload()
  await settled(page)
}

/** The clocks of the walk and the lights, in ms. */
const clocks = (page: Page) => page.locator('caribou-ridge').evaluate((el) =>
  ['.herd', '.lights'].map((q) => el.shadowRoot!.querySelector(q)!.getAnimations()[0]?.currentTime ?? null))

/** True when the picture of the scene changes in the time of a step. */
async function changes(page: Page): Promise<boolean> {
  // Off the button: Firefox can show its hover color late, after a reload.
  await page.mouse.move(0, 0)
  const { height } = (await page.locator('caribou-ridge .scene').boundingBox())!
  expect(height).toBeLessThan(page.viewportSize()!.height)
  const shot = () => page.locator('caribou-ridge .scene').screenshot({ animations: 'allow' })
  const before = await shot()
  await page.waitForTimeout(700)
  return !before.equals(await shot())
}

/** Holds the walk of the whole herd and the lights, so that only legs can change the picture. */
const onlyLegs = (page: Page) => page.locator('caribou-ridge').evaluate((el) => {
  const style = document.createElement('style')
  style.textContent = '.herd, .lights { animation: none !important; }'
  el.shadowRoot!.append(style)
})

test('the legs move, and Stop motion stops them, by keyboard too', async ({ page }) => {
  await gotoSettled(page, '/')
  await onlyLegs(page)
  expect(await changes(page)).toBe(true)
  await page.getByRole('button', { name: 'Stop motion' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Start motion' })).toBeFocused()
  expect(await changes(page)).toBe(false)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Stop motion' })).toBeFocused()
  expect(await changes(page)).toBe(true)
})

test('Stop motion holds after a reload, until Start motion', async ({ page }) => {
  await gotoSettled(page, '/')
  await page.getByRole('button', { name: 'Stop motion' }).click()
  await reloadSettled(page)
  await expect(page.getByRole('button', { name: 'Start motion' })).toBeVisible()
  expect(await changes(page)).toBe(false)
  // Not for a moment since the page opened.
  expect(await clocks(page)).toEqual([0, 0])
  await page.getByRole('button', { name: 'Start motion' }).click()
  await reloadSettled(page)
  await expect(page.getByRole('button', { name: 'Stop motion' })).toBeVisible()
  expect(await changes(page)).toBe(true)
  for (const ms of await clocks(page)) expect(ms).toBeGreaterThan(0)
})

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })
  test('the scene stands still, with no button for it', async ({ page }) => {
    await gotoSettled(page, '/')
    await expect(page.locator('caribou-ridge .stop')).toBeHidden()
    expect(await changes(page)).toBe(false)
  })
})

test('the start of the app does not move the sign-in', async ({ page }) => {
  const top = () => page.getByLabel('Your handle, or your server').evaluate((el) => el.getBoundingClientRect().top)
  await page.route('**/*.js', async (route) => { await new Promise((r) => setTimeout(r, 400)); await route.continue() })
  await page.goto('/', { waitUntil: 'commit' })
  await page.getByLabel('Your handle, or your server').waitFor()
  const first = await top()
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  expect(await top()).toBe(first)
})

test('largest text at 320 px: nothing is cut off sideways', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await gotoSettled(page, '/')
  await page.evaluate(() => document.documentElement.setAttribute('data-text-size', 'xl'))
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  const heading = page.getByRole('heading', { level: 1 })
  expect(await heading.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
})

for (const width of [870, 1024, 1280, 1600, 2560, 3840]) {
  test(`the moon is whole in the open sky at ${width} px, also with the largest text`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await gotoSettled(page, '/')
    for (const size of ['', 'xl']) {
      await page.evaluate((s) => document.documentElement.setAttribute('data-text-size', s), size)
      const box = async (l: ReturnType<Page['locator']>) => (await l.boundingBox())!
      const moon = await box(page.locator('caribou-ridge .moon'))
      const heading = await box(page.getByRole('heading', { level: 1 }))
      const card = await box(page.locator('caribou-signin-form'))
      expect(moon.y).toBeGreaterThanOrEqual(0)
      expect(moon.y + moon.height).toBeLessThanOrEqual(heading.y)
      expect(moon.x + moon.width).toBeLessThan(card.x)
    }
  })
}

for (const theme of ['dark', 'light']) {
  test(`no animal is behind the words, and the land has no end, at every width (${theme})`, async ({ page }) => {
    await gotoSettled(page, '/')
    await page.evaluate((t) => { document.documentElement.dataset.theme = t }, theme)
    for (const width of [320, 390, 870, 1280, 1920, 2560, 3840, 5120]) {
      await page.setViewportSize({ width, height: 1300 })
      for (const size of ['', 'xl']) {
        const { words, animals, land } = await page.evaluate((s) => {
          document.documentElement.dataset.textSize = s
          const landing = document.querySelector('litro-outlet > *')!.shadowRoot!.querySelector('caribou-landing')!.shadowRoot!
          const scene = landing.querySelector('caribou-ridge')!.shadowRoot!
          const boxes = (root: ParentNode, q: string) => [...root.querySelectorAll(q)].map((e) => e.getBoundingClientRect())
          const parts = boxes(scene, '.land')
          // By its own numbers: Firefox's box of an <svg> in an <svg> is not what it draws.
          const at = scene.querySelector<SVGGElement>('.herd')!.getScreenCTM()!
          return {
            words: Math.max(...boxes(landing, 'h1, .lead, .card').map((b) => b.bottom)),
            // The herd walks sideways only, so its top is the same at any time.
            animals: Math.min(...[...scene.querySelectorAll('.herd .c')].map((e) => Number(e.getAttribute('y')) * at.d + at.f)),
            land: [Math.min(...parts.map((b) => b.left)), Math.max(...parts.map((b) => b.right))],
          }
        }, size)
        expect(animals, `${width} ${size}`).toBeGreaterThan(words)
        expect(land[0], `${width} ${size}`).toBeLessThanOrEqual(0)
        expect(land[1], `${width} ${size}`).toBeGreaterThanOrEqual(width)
      }
    }
  })
}
