import { expect, test, type Page } from './_fixtures.js'
import { expectNoSidewaysScroll, openPage, signIn, storeTextSize } from './_text-size.js'
import { livePage } from './_server-page.js'

// Runs in the `mobile-webkit` project only. The accent color picker on the
// narrowest phone we support (320px wide): the swatches fit, in one row at
// the default text size and wrapped at the largest, and each swatch is a
// full touch target.

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
})

// Each swatch's box, and the picker's own box.
async function swatches(page: Page) {
  return livePage(page).locator('caribou-accent-picker').evaluate((host) => {
    const box = (el: Element) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), left: r.left, right: r.right, width: r.width, height: r.height } }
    return {
      picker: box(host),
      labels: [...host.shadowRoot!.querySelectorAll('label')].map(box),
    }
  })
}

for (const size of ['md', 'xl'] as const) {
  test(`the swatches fit a 320px phone at text size ${size}`, async ({ page }) => {
    if (size !== 'md') await storeTextSize(page, size)
    await signIn(page)
    await openPage(page, '/settings', 'caribou-accent-picker')
    await expectNoSidewaysScroll(page, `/settings at ${size}`)
    const { picker, labels } = await swatches(page)
    expect(labels).toHaveLength(6)
    // At the default size the six are one row.
    if (size === 'md') expect(new Set(labels.map((l) => l.top)).size).toBe(1)
    for (const label of labels) {
      expect(label.left).toBeGreaterThanOrEqual(picker.left - 0.5)
      expect(label.right).toBeLessThanOrEqual(picker.right + 0.5)
      expect(label.width).toBeGreaterThanOrEqual(44)
      expect(label.height).toBeGreaterThanOrEqual(44)
    }
    // There is a gap between neighbors on the same row.
    labels.slice(1).forEach((label, i) => {
      const prev = labels[i]
      if (prev && label.top === prev.top) expect(label.left - prev.right).toBeGreaterThan(0)
    })
    // A tap checks the color. The checked name is bold, so it is wider: at
    // the default size the row must stay one row whichever color is checked
    // (Blue, the default, is checked in the boxes measured above).
    const group = page.getByRole('group', { name: 'Accent color' })
    for (const name of size === 'md' ? ['Purple', 'Red', 'Orange', 'Green', 'Pink'] : ['Pink']) {
      await group.getByRole('radio', { name }).tap()
      await expect(page.locator('html')).toHaveAttribute('data-accent', name.toLowerCase())
      if (size === 'md') {
        const after = await swatches(page)
        expect(new Set(after.labels.map((l) => l.top)).size, `one row with ${name} checked`).toBe(1)
      }
    }
  })
}
