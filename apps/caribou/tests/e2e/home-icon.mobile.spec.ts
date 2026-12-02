import { expect, test } from './_fixtures.js'
import {
  BLUESKY_SESSION, MASTODON_SESSION, blockApp, expectHomeIcon, homeLink, networkAtFirstPaint, seedOnce,
  watchFirstPaint, type Shown,
} from './_home-icon.js'

// The phone bar's Home item shows the active account's network from the
// first paint, as the desktop rail does (home-icon.spec.ts), and the bar
// still fits a 320px screen.

const CASES: Array<[string, object[], Shown]> = [
  ['signed out', [], 'none'],
  ['a Mastodon account', [MASTODON_SESSION], 'mastodon'],
  ['a Bluesky account', [BLUESKY_SESSION], 'bluesky'],
]

for (const [name, sessions, shown] of CASES) {
  test(`${name}: the bar's Home shows its icon from the first paint, at 320px too`, async ({ page }) => {
    await blockApp(page)
    if (sessions.length) await seedOnce(page, sessions)
    await watchFirstPaint(page)
    await page.goto('/home')
    expect(await networkAtFirstPaint(page)).toBe(shown === 'none' ? null : shown)
    await expectHomeIcon(page, shown)

    await page.setViewportSize({ width: 320, height: 640 })
    await expectHomeIcon(page, shown)
    const box = (await homeLink(page).boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(44)
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  })
}
