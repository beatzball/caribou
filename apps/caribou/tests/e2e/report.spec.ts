import { expect, test } from './_fixtures.js'
import { API, BOB, card, collectErrors, homeWith, json, openBob, relationship } from './_moderation.js'
import { REMOTE_BOB, dialog, reports, status } from './_report.js'

// Report a post or an account (#374). Every request goes to a fake server.

test('a post: the reader sees where it goes, then sends it with the keyboard', async ({ page }) => {
  const errors = collectErrors(page)
  const got = await reports(page)
  await homeWith(page, [status('p1', REMOTE_BOB)])
  await card(page, 'p1').getByRole('button', { name: 'More actions' }).click()
  await card(page, 'p1').getByRole('button', { name: 'Report post…' }).click()
  await expect(dialog(page)).toContainText('This report goes to the moderators of example.social, your server.')
  await dialog(page).getByRole('button', { name: 'Send report' }).click()
  await expect(dialog(page).getByRole('alert')).toHaveText('Choose what is wrong first.')
  expect(got).toEqual([])
  await page.keyboard.press('Space')
  await dialog(page).getByLabel('Anything to add?').fill('ads')
  await dialog(page).getByLabel(/Also send a copy/).check()
  await dialog(page).getByRole('button', { name: 'Send report' }).press('Enter')
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByText('Report sent to the moderators of example.social.')).toBeVisible()
  expect(got).toEqual([{ account_id: 'b1', status_ids: ['p1'], comment: 'ads', forward: true, category: 'spam' }])
  await expect(card(page, 'p1').getByRole('button', { name: 'More actions' })).toBeFocused()
  expect(errors).toEqual([])
})

test('Escape sends nothing', async ({ page }) => {
  const got = await reports(page)
  await homeWith(page, [status('p1', BOB)])
  await card(page, 'p1').getByRole('button', { name: 'More actions' }).click()
  await card(page, 'p1').getByRole('button', { name: 'Report post…' }).click()
  await dialog(page).getByLabel('Spam').check()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  expect(got).toEqual([])
})

test('an account, from its profile', async ({ page }) => {
  const got = await reports(page)
  await page.route(`${API}/v1/accounts/relationships*`, (route) => route.fulfill(json([relationship('b1')])))
  await openBob(page)
  await page.getByRole('button', { name: 'More actions for @bob' }).click()
  await page.getByRole('button', { name: 'Report @bob…' }).click()
  await expect(dialog(page).getByLabel(/Also send a copy/)).toHaveCount(0)
  await dialog(page).getByLabel('It breaks the rules').check()
  await dialog(page).getByRole('button', { name: 'Send report' }).click()
  await expect(dialog(page)).toHaveCount(0)
  expect(got).toEqual([{ account_id: 'b1', comment: '', forward: false, category: 'violation' }])
})
