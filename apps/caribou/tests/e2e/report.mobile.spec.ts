import { test } from './_fixtures.js'
import { card, homeWith } from './_moderation.js'
import { REMOTE_BOB, dialog, expectFits, reports, status } from './_report.js'

test('the report dialog fits a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await reports(page)
  await homeWith(page, [status('p1', { ...REMOTE_BOB, acct: `${'long'.repeat(8)}@other.example` })])
  await card(page, 'p1').getByRole('button', { name: 'More actions' }).tap()
  await card(page, 'p1').getByRole('button', { name: 'Report post…' }).tap()
  await dialog(page).waitFor()
  await expectFits(page)
})
