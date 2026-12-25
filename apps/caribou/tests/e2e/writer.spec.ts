import { expect, test, type Page } from './_fixtures.js'
import { watchFor, writerHome } from './_writer.js'

// "The writer" (README): the side bar is about the post the reader chose.
const card = (page: Page, n: number) => page.locator('litro-outlet > :not([hidden]) caribou-status-card').nth(n)
const writer = (page: Page) => page.locator('caribou-right-rail caribou-writer')
const edge = async (page: Page, n: number) => {
  const box = (await card(page, n).locator('.row').boundingBox())!
  await page.mouse.click(box.x + 20, box.y + box.height - 4)
}

test.beforeEach(({ page }) => page.setViewportSize({ width: 1280, height: 800 }))

test('a click on the edge of a post shows its writer, and moves nothing in the feed', async ({ page }) => {
  const asked = await writerHome(page)
  await expect(writer(page)).toHaveCount(0)
  const tops = () => page.locator('litro-outlet > :not([hidden]) caribou-status-card').evaluateAll((all) => all.map((c) => c.getBoundingClientRect().top))
  const before = await tops()
  await edge(page, 0)
  await expect(writer(page).getByRole('link', { name: 'Maren Aas @maren@example.social' })).toHaveAttribute('href', '/@maren@example.social')
  await expect(writer(page)).toContainText('Deckhand on the night ferry.')
  await expect(writer(page)).toContainText('You follow each other.')
  await expect(writer(page)).toContainText('Followed by Odd Lien and Ines Duarte, who you follow.')
  await expect(card(page, 0)).toHaveAttribute('data-chosen')
  expect(await tops()).toEqual(before)
  expect(page.url()).toMatch(/\/home$/)
  await edge(page, 1)
  await expect(writer(page)).toContainText('They follow you. You do not follow them.')
  await expect(card(page, 0)).not.toHaveAttribute('data-chosen')
  await expect.poll(() => asked.known).toEqual(['maren', 'odd'])
  // Back to the first: kept, so not asked again.
  await edge(page, 0)
  await expect(writer(page)).toContainText('You follow each other.')
  await page.waitForTimeout(400)
  expect(asked.known).toEqual(['maren', 'odd'])
})

test('j and k choose too; only the post the reader stops on is asked for', async ({ page }) => {
  const asked = await writerHome(page)
  for (let i = 0; i < 3; i++) await page.keyboard.press('j')
  await expect(writer(page)).toContainText('Ines Duarte')
  await expect(writer(page)).toContainText('You follow each other.')
  expect(asked.known).toEqual(['ines'])
})

test('scrolling never changes it', async ({ page }) => {
  await writerHome(page)
  await edge(page, 0)
  await expect(writer(page)).toContainText('Maren Aas')
  await page.setViewportSize({ width: 1280, height: 320 })
  const box = (await card(page, 2).boundingBox())!
  expect(box.y).toBeGreaterThan(320)
  await page.mouse.move(600, 200)
  await page.mouse.wheel(0, 2000)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0)
  await expect(card(page, 2)).toBeInViewport()
  await page.waitForTimeout(400)
  await expect(writer(page)).toContainText('Maren Aas')
})

test('About the writer in the More menu does the same, says so, and gives focus back', async ({ page }) => {
  await writerHome(page)
  const more = card(page, 1).getByRole('button', { name: 'More actions for post by @odd' })
  await more.click()
  await card(page, 1).getByRole('button', { name: 'About the writer' }).click()
  await expect(writer(page)).toContainText('Odd Lien')
  await expect(page.locator('litro-outlet > :not([hidden]) caribou-right-rail').getByText('About Odd Lien: in the side bar.')).toBeAttached()
  await expect(more).toBeFocused()
})

test('the private note: shows, saves on leaving the box, and a failure keeps the text', async ({ page }) => {
  const asked = await writerHome(page)
  const logs: string[] = []
  page.on('console', (m) => logs.push(m.text()))
  const sent = watchFor(page, 'umbrella')
  await edge(page, 0)
  const box = writer(page).getByRole('textbox', { name: 'Your note on Maren Aas' })
  await expect(box).toHaveValue('Night ferry. Has the winter log.')
  await box.fill('Has my blue umbrella.')
  // Choosing another post leaves the box, so it saves for the right person.
  await edge(page, 1)
  await expect(writer(page).getByRole('textbox', { name: 'Your note on Odd Lien' })).toHaveValue('')
  await expect.poll(() => asked.notes).toEqual(['maren: Has my blue umbrella.'])
  await edge(page, 0)
  await expect(box).toHaveValue('Has my blue umbrella.')
  asked.failNote = true
  await box.fill('Has my red umbrella.')
  await box.press('ControlOrMeta+Enter')
  await expect(writer(page).getByRole('status')).toHaveText('Could not save your note. The text is still here.')
  await expect(box).toHaveValue('Has my red umbrella.')
  asked.failNote = false
  await writer(page).getByRole('button', { name: 'Try again' }).click()
  await expect(writer(page).getByRole('status')).toHaveText('Saved.')
  expect(asked.notes.at(-1)).toBe('maren: Has my red umbrella.')
  expect(sent.addresses).toEqual([])
  expect(new Set(sent.bodies)).toEqual(new Set(['POST https://example.social/api/v1/accounts/maren/note']))
  expect(logs.join(' ')).not.toContain('umbrella')
})

test('a reload asks while a note is not saved, and not after', async ({ page }) => {
  const asked = await writerHome(page)
  let questions = 0
  page.on('dialog', (d) => { questions++; void d.accept() })
  // The page's own reload: Playwright's Firefox never asks for `page.reload()`.
  const reload = async () => {
    const loaded = page.waitForEvent('load')
    await page.evaluate(() => { setTimeout(() => location.reload()) })
    await loaded
  }
  await edge(page, 0)
  const box = writer(page).getByRole('textbox', { name: 'Your note on Maren Aas' })
  asked.failNote = true
  await box.focus()
  await box.pressSequentially('Umbrella. ')
  await expect(writer(page).getByRole('status')).toContainText('Could not save')
  await reload()
  expect(questions).toBe(1)
  asked.failNote = false
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await expect(page.locator('litro-outlet > *')).toHaveCount(1)
  await card(page, 2).waitFor()
  await edge(page, 0)
  await box.focus()
  await box.pressSequentially('Umbrella. ')
  // One second after the last key, with the focus still in the box.
  await expect(writer(page).getByRole('status')).toHaveText('Saved.')
  await expect(box).toBeFocused()
  await reload()
  expect(questions).toBe(1)
})
