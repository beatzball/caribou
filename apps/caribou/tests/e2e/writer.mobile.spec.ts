import { expect, test } from './_fixtures.js'
import { writerHome } from './_writer.js'

test('on a phone, About the writer opens a sheet; Close gives focus back', async ({ page }) => {
  const asked = await writerHome(page)
  const card = page.locator('litro-outlet > :not([hidden]) caribou-status-card').first()
  const more = card.getByRole('button', { name: 'More actions for post by @maren' })
  await more.click()
  await card.getByRole('button', { name: 'About the writer' }).click()
  const sheet = page.getByRole('dialog', { name: 'About the writer' })
  await expect(sheet).toContainText('Maren Aas')
  await expect(sheet).toContainText('You follow each other.')
  await expect(sheet).toContainText('Followed by Odd Lien and Ines Duarte, who you follow.')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  // Close saves what was typed.
  await sheet.getByRole('textbox', { name: 'Your note on Maren Aas' }).fill('Has my umbrella.')
  await sheet.getByRole('button', { name: 'Close' }).click()
  await expect.poll(() => asked.notes).toEqual(['maren: Has my umbrella.'])
  await expect(sheet).toHaveCount(0)
  await expect(more).toBeFocused()
  // The hidden side bar asked for nothing.
  expect(asked.known).toEqual(['maren'])
  // A link in the sheet leaves the page and takes the sheet with it.
  await more.click()
  await card.getByRole('button', { name: 'About the writer' }).click()
  await sheet.getByRole('link', { name: /Maren Aas/ }).click()
  await page.waitForURL('**/@maren@example.social')
  await expect(sheet).toHaveCount(0)
})

test('the sheet stays with its page: Back or Forward closes it, or stops one that still loads', async ({ page }) => {
  await writerHome(page)
  const card = page.locator('litro-outlet > :not([hidden]) caribou-status-card').first()
  const sheet = page.getByRole('dialog', { name: 'About the writer' })
  const about = async () => {
    await card.getByRole('button', { name: 'More actions for post by @maren' }).click()
    await card.getByRole('button', { name: 'About the writer' }).click()
  }
  // An entry to go forward to.
  await card.locator('a.author').click()
  await page.waitForURL('**/@maren@example.social')
  await page.goBack()
  await page.waitForURL('**/home')
  let release!: () => void
  const held = new Promise<void>((done) => { release = done })
  let asked = 0
  await page.route(/caribou-writer-sheet[^/]*\.js/, async (route) => { asked++; await held; await route.continue() })
  await about()
  await expect.poll(() => asked).toBe(1)
  await page.goForward()
  await page.waitForURL('**/@maren@example.social')
  release()
  await page.waitForTimeout(500)
  await expect(sheet).toHaveCount(0)
  await page.goBack()
  await page.waitForURL('**/home')
  await about()
  await expect(sheet).toContainText('Maren Aas')
  await page.goForward()
  await page.waitForURL('**/@maren@example.social')
  await expect(sheet).toHaveCount(0)
})

test('a save that fails after the sheet closed is said once, and the text is there again', async ({ page }) => {
  const asked = await writerHome(page)
  const card = page.locator('litro-outlet > :not([hidden]) caribou-status-card').first()
  const sheet = page.getByRole('dialog', { name: 'About the writer' })
  const note = sheet.getByRole('textbox', { name: 'Your note on Maren Aas' })
  const about = async () => {
    await card.getByRole('button', { name: 'More actions for post by @maren' }).click()
    await card.getByRole('button', { name: 'About the writer' }).click()
  }
  await about()
  asked.failNote = true
  await note.fill('Has my umbrella.')
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)
  const said = page.getByText('Could not save your note on Maren Aas.')
  await expect(said).toHaveCount(1)
  await expect(page.locator('caribou-toaster')).not.toContainText('umbrella')
  await about()
  await expect(note).toHaveValue('Has my umbrella.')
  asked.failNote = false
  await sheet.getByRole('button', { name: 'Try again' }).click()
  await expect(sheet.getByRole('status')).toHaveText('Saved.')
  await expect(note).toBeFocused()
  expect(asked.notes).toEqual(['maren: Has my umbrella.'])
})
