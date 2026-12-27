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

/** The clocks of the light in the first and the last band, in ms. */
const clocks = (page: Page) => page.locator('caribou-ridge').evaluate((el) =>
  ['.b', '.b:last-child'].map((q) => el.shadowRoot!.querySelector(q)!.getAnimations()[0]?.currentTime ?? null))

/** The first flight (after 3 s) never comes, however slow the machine is: only the light moves. */
const noFlight = (page: Page) => page.addInitScript(() => {
  const real = window.setTimeout
  window.setTimeout = ((f: () => void, ms?: number, ...rest: unknown[]) => ms === 3000 ? 0 : real(f, ms, ...rest)) as typeof setTimeout
})

/** True when the picture of the scene changes in the time of a wink. */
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

/** Every part of the scene that an animation or a transition moves now. */
const moving = (page: Page) => page.locator('caribou-ridge').evaluate((el) => [...new Set([...el.shadowRoot!.querySelectorAll('.scene *')]
  .flatMap((e) => e.getAnimations().filter((a) => a.playState === 'running').map(() => e.getAttribute('class')!.split(' ')[0]!)))].sort())
/** The numbers of the caribou that look up. */
const lookUp = (page: Page) => page.locator('caribou-ridge').evaluate((el) => [...el.shadowRoot!.querySelectorAll('.up')].map((e) => /n(\d)/.exec(e.getAttribute('class')!)![1]))

test('light walks through the sky, the herd stands, and Stop motion stops it, by keyboard too', async ({ page }) => {
  await noFlight(page)
  await gotoSettled(page, '/')
  expect(await changes(page)).toBe(true)
  expect(await moving(page)).toEqual(['b'])
  await page.getByRole('button', { name: 'Stop motion' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Start motion' })).toBeFocused()
  expect(await changes(page)).toBe(false)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Stop motion' })).toBeFocused()
  expect(await changes(page)).toBe(true)
})

test('Stop motion holds after a reload, until Start motion', async ({ page }) => {
  await noFlight(page)
  await gotoSettled(page, '/')
  await page.getByRole('button', { name: 'Stop motion' }).click()
  await reloadSettled(page)
  await expect(page.getByRole('button', { name: 'Start motion' })).toBeVisible()
  // Chromium draws a few edges anew right after the load, one color step off.
  await expect.poll(() => changes(page)).toBe(false)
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

test.describe('the flights', () => {
  test.beforeEach(async ({ page }) => { await page.clock.install() })
  /** The page of the router was hidden, and learns a little later that it is on the screen. */
  async function openMoving(page: Page) {
    await gotoSettled(page, '/')
    await page.locator('caribou-ridge .moves').waitFor()
  }

  for (const [theme, flyer, down] of [['dark', 'star', 6000], ['light', 'birds', 9000]] as const) {
    test(`something flies over, one or two look up at it, and they come back (${theme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme })
      await openMoving(page)
      await page.clock.runFor(3100)
      expect(await moving(page)).toContain(flyer)
      await page.clock.runFor(1700)
      expect(await lookUp(page)).toEqual(['2', '4'])
      // The head turns, and only the head.
      const turned = () => page.locator('caribou-ridge').evaluate((el) => [...el.shadowRoot!.querySelectorAll('.looker')]
        .filter((e) => new DOMMatrix(getComputedStyle(e.querySelector('.head')!).transform).b < -0.4).length)
      await expect.poll(turned).toBe(2)
      await page.clock.runFor(down - 1700)
      expect(await lookUp(page)).toEqual([])
      await expect.poll(turned).toBe(0)
      await page.clock.runFor(20_000 - down)
      await page.clock.runFor(1500)
      expect(await lookUp(page)).toEqual(['1'])
    })
  }

  test('a new theme brings the other flyer', async ({ page }) => {
    await openMoving(page)
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light' })
    await page.clock.runFor(3100)
    expect(await moving(page)).toContain('birds')
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark' })
    // The birds that still fly have no color in the night.
    await expect(page.locator('caribou-ridge .birds')).toHaveCSS('color', 'rgba(0, 0, 0, 0)')
    await page.clock.runFor(20_000)
    expect(await moving(page)).toContain('star')
  })

  test('Stop motion ends a flight at once, and none comes until Start motion', async ({ page }) => {
    await openMoving(page)
    await page.clock.runFor(4000)
    expect(await lookUp(page)).toHaveLength(2)
    const heads = () => page.locator('caribou-ridge').evaluate((el) => [...el.shadowRoot!.querySelectorAll('.head')]
      .filter((e) => !new DOMMatrix(getComputedStyle(e).transform).isIdentity).length)
    await expect.poll(heads).toBeGreaterThan(0)
    // The first frame after the press: the heads are down, and nothing is on its way.
    const first = await page.locator('caribou-ridge').evaluate(async (el) => {
      el.shadowRoot!.querySelector<HTMLElement>('.stop')!.click()
      await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete
      const parts = [...el.shadowRoot!.querySelectorAll('.scene *')]
      return {
        turned: parts.filter((e) => e.matches('.head') && !new DOMMatrix(getComputedStyle(e).transform).isIdentity).length,
        running: parts.flatMap((e) => e.getAnimations()).filter((a) => a.playState === 'running').length,
      }
    })
    expect(first).toEqual({ turned: 0, running: 0 })
    await page.getByRole('button', { name: 'Start motion' }).waitFor()
    expect(await lookUp(page)).toEqual([])
    await page.clock.runFor(60_000)
    expect(await moving(page)).toEqual([])
    expect(await changes(page)).toBe(false)
    await page.getByRole('button', { name: 'Start motion' }).click()
    await page.getByRole('button', { name: 'Stop motion' }).waitFor()
    await page.clock.runFor(3100)
    expect(await moving(page)).toContain('star')
  })

  /**
   * The moments (in % of the flight that is on its way) in which the star with
   * its tail, or the box of the whole flock, is nearer than 16 px to any words.
   */
  const near = (page: Page) => page.evaluate(() => {
    const landing = document.querySelector('litro-outlet > *')!.shadowRoot!.querySelector('caribou-landing')!.shadowRoot!
    const form = landing.querySelector('caribou-signin-form')!.shadowRoot!
    const scene = landing.querySelector('caribou-ridge')!.shadowRoot!
    const words = [...landing.querySelectorAll('.brand, h1, .lead'), form.querySelector('label')!, form.querySelector('.next')!].flatMap((e) => {
      const range = document.createRange()
      range.selectNodeContents(e)
      return [...range.getClientRects()]
    })
    const [flyer, flight] = ['.star', '.birds'].map((q) => scene.querySelector(q)!).flatMap((e) => e.getAnimations().map((a) => [e, a] as const))[0]!
    flight.pause()
    const host = scene.querySelector('.scene')!.getBoundingClientRect()
    const far = 15.5 // 16, less the rounding.
    const out: number[] = []
    for (let t = 0; t <= 100; t += 2) {
      flight.currentTime = Number(flight.effect!.getTiming().duration) * Math.min(t / 100, 0.999)
      const at = new DOMMatrix(getComputedStyle(flyer).transform)
      // Points of the star: its tail is a slanted line, less than its box.
      const parts = flyer.localName === 'svg' ? [flyer.getBoundingClientRect()] : Array.from({ length: 16 }, (_, i) =>
        new DOMRect(at.e + host.left - at.a * i * 10, at.f + host.top - at.b * i * 10, 0, 0))
      if (parts.some((p) => words.some((w) => p.left < w.right + far && p.right > w.left - far && p.top < w.bottom + far && p.bottom > w.top - far))) out.push(t)
    }
    return out
  })

  for (const theme of ['dark', 'light'] as const) {
    test(`a flight stays 16 px clear of the words, at any width and text size (${theme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme })
      for (const width of [320, 390, 600, 870, 1024, 1280, 1920]) {
        for (const size of ['', 'xl']) {
          await page.setViewportSize({ width, height: 900 })
          await openMoving(page)
          await page.evaluate((s) => { document.documentElement.dataset.textSize = s }, size)
          await page.clock.runFor(3100)
          expect(await near(page), `${width} ${size}`).toEqual([])
        }
      }
    })

    // The fonts of each system have another width: here the heading takes them all.
    for (const size of ['', 'xl']) {
      test(`the same with narrow and wide fonts (${theme}, ${size || 'normal'} text)`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme })
        await openMoving(page)
        await page.evaluate((s) => { document.documentElement.dataset.textSize = s }, size)
        const stop = page.locator('caribou-ridge .stop')
        for (const width of [861, 870, 940, 1024, 1150, 1300]) {
          await page.setViewportSize({ width, height: 900 })
          for (const spacing of [-0.06, -0.03, 0, 0.03, 0.06]) {
            await page.locator('caribou-landing h1').evaluate((el, s) => { (el as HTMLElement).style.letterSpacing = `${s}em` }, spacing)
            // Ends the last flight; the next one comes 3 s after the start.
            await stop.evaluate((el) => (el as HTMLElement).click())
            await expect(page.locator('caribou-ridge .moves')).toHaveCount(0)
            await stop.evaluate((el) => (el as HTMLElement).click())
            await page.locator('caribou-ridge .moves').waitFor()
            await page.clock.runFor(3100)
            expect(await near(page), `${width}, ${spacing}em`).toEqual([])
          }
        }
      })
    }
  }
})

for (const deviceScaleFactor of [1, 2]) {
  test.describe(`at ${deviceScaleFactor}x`, () => {
    test.use({ deviceScaleFactor })
    test('the cut at the neck does not show, with the head down or up', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('caribou.motion', 'stopped'))
      await gotoSettled(page, '/')
      // In one color, a gap or a line would show the land through it.
      await page.locator('caribou-ridge').evaluate((el) => {
        const flat = document.createElement('style')
        flat.textContent = '.c { --coat: #f00; --coat-b: #f00; --mane: #f00; } .head { transition: none !important; }'
        el.shadowRoot!.append(flat)
      })
      for (const up of [false, true]) {
        const points = await page.locator('caribou-ridge').evaluate((el, up) => {
          // On both sides of the cut and on it, inside of the animal with the head up and down.
          const GROWN = [[122, 58], [128, 54], [134, 52], [136, 58], [138, 64], [140, 70], [140, 76], [138, 82], [124, 68], [130, 66]]
          const CALF = [[120, 62], [124, 66], [128, 64], [130, 60], [132, 66], [132, 72], [132, 78], [128, 84]]
          return [...el.shadowRoot!.querySelectorAll('.looker')].flatMap((e) => {
            e.classList.toggle('up', up)
            // The part that is always at rest has the numbers of the drawing.
            const at = e.querySelector<SVGGElement>('.far')!.getScreenCTM()!
            return (e.classList.contains('n2') ? CALF : GROWN).map(([x, y]) => [x! * at.a + at.e, y! * at.d + at.f])
          })
        }, up)
        const png = await page.screenshot()
        const other = await page.evaluate(async ({ png, points }) => {
          const image = new Image()
          image.src = `data:image/png;base64,${png}`
          await image.decode()
          const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight })
          const context = canvas.getContext('2d')!
          context.drawImage(image, 0, 0)
          const scale = canvas.width / innerWidth
          return points.map(([x, y]) => [...context.getImageData(Math.floor(x! * scale), Math.floor(y! * scale), 1, 1).data])
            .flatMap(([r, g, b], i) => r! > 245 && g! < 10 && b! < 10 ? [] : [`${i}: ${r},${g},${b}`])
        }, { png: png.toString('base64'), points })
        expect(other, up ? 'up' : 'down').toEqual([])
      }
    })
  })
}
