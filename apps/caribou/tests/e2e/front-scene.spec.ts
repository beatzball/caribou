import { expect, test, type Page } from './_fixtures.js'
import { ratio } from './_contrast.js'

// The scene on `/` (app README, "The front page", rule 6).

// Higher than the scene with any font. For an element that does not fit,
// Playwright makes the window bigger for the screenshot. The browser then
// draws some edges anew, one or two color steps off, with nothing moving.
test.use({ viewport: { width: 1280, height: 1000 } })

// The night: its lights and stars are drawn only then. The last test takes both.
test.use({ colorScheme: 'dark' })

const FIELD = 'Sign in with your handle or server'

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
  const top = () => page.getByLabel(FIELD).evaluate((el) => el.getBoundingClientRect().top)
  await page.route('**/*.js', async (route) => { await new Promise((r) => setTimeout(r, 400)); await route.continue() })
  await page.goto('/', { waitUntil: 'commit' })
  await page.getByLabel(FIELD).waitFor()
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
      const moon = await box(page.locator('caribou-ridge .high'))
      const heading = await box(page.getByRole('heading', { level: 1 }))
      expect(moon.y).toBeGreaterThanOrEqual(0)
      expect(moon.y + moon.height).toBeLessThanOrEqual(heading.y)
      expect(moon.x + moon.width).toBeLessThanOrEqual(width)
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
            words: Math.max(...boxes(landing, 'h1, .lead, .signin').map((b) => b.bottom)),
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

/**
 * The lowest contrast of the words on the scene, for each part: the color of
 * the words against every pixel that is behind them (not the stars: they are
 * dots, smaller than a stroke of a letter).
 * `reader` reads the picture: a page with JavaScript off cannot.
 */
async function lowestContrast(page: Page, reader = page): Promise<Record<string, number>> {
  const parts = await page.evaluate(() => {
    const landing = document.querySelector('litro-outlet > *')!.shadowRoot!.querySelector('caribou-landing')!.shadowRoot!
    const form = landing.querySelector('caribou-signin-form')!.shadowRoot!
    const hide = document.createElement('style')
    hide.textContent = '#stars, .stars { visibility: hidden; }'
    landing.querySelector('caribou-ridge')!.shadowRoot!.append(hide)
    const found = [...landing.querySelectorAll<HTMLElement>('.brand, h1, .lead'), ...form.querySelectorAll<HTMLElement>('label, .next p')]
    const out = found.filter((el) => el.checkVisibility()).map((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      const color = getComputedStyle(el).color.match(/[\d.]+/g)!.map(Number)
      const rects = [...range.getClientRects()].map((r) => [r.left, r.top + scrollY, r.width, r.height])
      return { name: el.id || el.getAttribute('role') || el.className || el.localName, color, rects }
    })
    // Now only what is behind the words is left.
    for (const el of found) for (const e of [el, ...el.querySelectorAll<HTMLElement>('*')]) { e.style.color = 'transparent'; if (e.localName === 'img') e.style.opacity = '0' }
    return out
  })
  const png = await page.screenshot({ scale: 'css', fullPage: true })
  const behind = await reader.evaluate(async ({ png, parts }) => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight })
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    return parts.map(({ rects }) => {
      const colors = new Set<number>()
      for (const [x, y, w, h] of rects as [number, number, number, number][]) {
        if (w < 1 || h < 1) continue
        const { data } = context.getImageData(Math.floor(x), Math.floor(y), Math.ceil(w), Math.ceil(h))
        for (let i = 0; i < data.length; i += 4) colors.add(data[i]! << 16 | data[i + 1]! << 8 | data[i + 2]!)
      }
      return [...colors]
    })
  }, { png: png.toString('base64'), parts })
  const out: Record<string, number> = {}
  parts.forEach(({ name, color }, i) => {
    const low = Math.min(...behind[i]!.map((c) => ratio(color, [c >> 16, c >> 8 & 255, c & 255])))
    out[name] = Math.min(out[name] ?? Infinity, low)
  })
  return out
}

for (const theme of ['dark', 'light'] as const) {
  test.describe(`the words on the scene (${theme})`, () => {
    // The northern light stands still at its full light.
    test.use({ colorScheme: theme, contextOptions: { reducedMotion: 'reduce' } })
    const ALWAYS = ['brand', 'h1', 'lead', 'label']
    // Each state, and the part under the field that it shows.
    const STATES: Record<string, [string, (page: Page) => Promise<void>]> = {
      empty: ['p', async () => {}],
      typed: ['p', (page) => page.getByLabel(FIELD).fill('@alice@example.social')],
      error: ['alert', async (page) => {
        await page.getByRole('button', { name: 'Continue' }).click()
        await expect(page.getByRole('alert')).toBeVisible()
      }],
      question: ['ask', async (page) => {
        await page.route('**/api/signin/check', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
        await page.getByLabel(FIELD).fill('a-long-name-for-a-server.example.social')
        await page.getByLabel(FIELD).press('Enter')
        await expect(page.getByRole('group')).toBeVisible()
      }],
    }
    /** Under 4.5, or not a number: every part must be there, with colors behind it. */
    function tooLow(found: Record<string, number>, under: string, at: string): string[] {
      expect(Object.keys(found).sort(), at).toEqual([...ALWAYS, under].sort())
      return Object.entries(found).filter(([, n]) => !(Number.isFinite(n) && n >= 4.5)).map(([part, n]) => `${at} ${part}: ${n.toFixed(2)}`)
    }
    const WIDTHS = [320, 390, 600, 870, 1280, 1920]
    test('reach 4.5:1 at every width and text size: no JavaScript', async ({ page, browser }) => {
      const context = await browser.newContext({ javaScriptEnabled: false, colorScheme: theme, reducedMotion: 'reduce' })
      const plain = await context.newPage()
      const low: string[] = []
      for (const width of WIDTHS) {
        await plain.setViewportSize({ width, height: 1000 })
        for (const size of ['', 'xl']) {
          await plain.goto(new URL('/', test.info().project.use.baseURL).href)
          await plain.evaluate(([t, s]) => { document.documentElement.dataset.theme = t; document.documentElement.dataset.textSize = s }, [theme, size])
          await expect(plain.getByText('To sign in, turn on JavaScript.')).toBeVisible()
          low.push(...tooLow(await lowestContrast(plain, page), 'no-script', `${width} ${size || 'normal'}`))
        }
      }
      await context.close()
      expect(low).toEqual([])
    })
    for (const [state, [under, act]] of Object.entries(STATES)) {
      test(`reach 4.5:1 at every width and text size: ${state}`, async ({ page }) => {
        const low: string[] = []
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: 1000 })
          for (const size of ['', 'xl']) {
            await gotoSettled(page, '/')
            await page.evaluate((s) => { document.documentElement.dataset.textSize = s }, size)
            await act(page)
            low.push(...tooLow(await lowestContrast(page), under, `${width} ${size || 'normal'}`))
          }
        }
        expect(low).toEqual([])
      })
    }
  })
}

test('the field and the arrow stay where they are, whatever the words under them say', async ({ page }) => {
  await page.route('**/api/signin/check', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }))
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 1000 })
    await gotoSettled(page, '/')
    const field = page.getByLabel(FIELD)
    const arrow = page.locator('caribou-signin-form #go').getByRole('button')
    const at = async () => [await field.boundingBox(), await arrow.boundingBox()]
    const first = await at()
    expect(Math.min(first[1]!.width, first[1]!.height)).toBeGreaterThanOrEqual(44)
    await arrow.click()
    await expect(page.getByRole('alert')).toContainText('Type the full handle')
    await expect(field).toBeFocused()
    expect(await at()).toEqual(first)
    await field.fill('a-long-name-for-a-server.example.social')
    expect(await at()).toEqual(first)
    await field.press('Enter')
    await expect(page.getByRole('group')).toBeVisible()
    expect(await at()).toEqual(first)
  }
})

test('the arrow lights up as the reader types, and is never out of use', async ({ page }) => {
  await gotoSettled(page, '/')
  const field = page.getByLabel(FIELD)
  const arrow = page.locator('caribou-signin-form #go').getByRole('button')
  const accent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent-blue').trim())
  const rgb = `rgb(${[1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16)).join(', ')})`
  for (const [text, lit] of [['', false], ['a', true], ['', false], ['alice.bsky.social', true]] as const) {
    await field.fill(text)
    // At once: on a slow way the arrow and its fill would meet in one color.
    expect(await arrow.evaluate((el) => getComputedStyle(el).transitionProperty)).toBe('box-shadow')
    if (lit) await expect(arrow).toHaveCSS('background-color', rgb)
    else await expect(arrow).not.toHaveCSS('background-color', rgb)
    await expect(arrow).toHaveCSS('opacity', '1')
    await expect(arrow).toBeEnabled()
    expect(await arrow.evaluate((el) => el.hasAttribute('disabled') || el.hasAttribute('aria-disabled'))).toBe(false)
  }
})
