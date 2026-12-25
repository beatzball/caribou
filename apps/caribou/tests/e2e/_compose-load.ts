import type { Page } from '@playwright/test'

/**
 * Defines `<caribou-compose-dialog>` on a signed-out fixture page. The app
 * loads its code only for a signed-in reader (`components/_composer.ts`), so
 * this finds the chunk's name in the scripts that are loaded, and imports it.
 */
export async function loadComposeDialog(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const scripts = performance.getEntriesByType('resource').map((r) => r.name).filter((n) => n.includes('/_litro/'))
    for (const url of scripts) {
      const name = /caribou-compose-dialog-[\w-]+\.js/.exec(await (await fetch(url)).text())?.[0]
      if (!name) continue
      await import(`/_litro/assets/${name}`)
      return
    }
    throw new Error('No loaded script names the compose dialog chunk')
  })
}
