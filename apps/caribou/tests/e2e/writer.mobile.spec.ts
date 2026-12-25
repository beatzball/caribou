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
  await sheet.getByRole('button', { name: 'Close' }).click()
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
