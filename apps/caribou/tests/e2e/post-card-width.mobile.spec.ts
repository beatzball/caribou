import { expect, test, type Page } from './_fixtures.js'
import { SSR_STATUS } from './_status-card-ssr.js'

// #357: in WebKit a long handle made the page scroll sideways on a phone.

const HANDLE = 'a_very_long_account_name_here@a-very-long-server-name.social.example'
const NAME = 'Averyveryverylongdisplaynamewithnospacesatallinit'

// The real components with fixture data, in the signed-out timeline page.
async function mountCard(page: Page, variant: string) {
  await page.goto('/local')
  await page.locator('litro-outlet[data-litro-settled]').waitFor({ state: 'attached' })
  await page.waitForFunction(() => !!customElements.get('caribou-status-card'))
  await page.evaluate(async ({ source, variant, handle, name }) => {
    document.body.replaceChildren()
    document.body.style.margin = '0'
    const account = { ...source.account, acct: handle, username: handle.split('@')[0], displayName: name }
    const quoted = { ...source, id: 'q', account, content: '<p>quoted</p>' }
    const inner = { ...source, id: 'i', account, editedAt: source.createdAt,
      quote: { state: 'accepted', quotedStatus: quoted } }
    const card = document.createElement('caribou-status-card') as HTMLElement & {
      status: unknown; variant: string; updateComplete: Promise<boolean>
    }
    card.variant = variant
    card.status = { ...source, id: 'b', account, reblog: inner }
    document.body.append(card)
    await card.updateComplete
  }, { source: SSR_STATUS, variant, handle: HANDLE, name: NAME })
}

for (const width of [320, 375]) {
  for (const size of [null, 'xl']) {
    for (const variant of ['timeline', 'focused', 'ancestor', 'descendant']) {
      test(`a long handle fits at ${width}px, ${size ?? 'default'} text, ${variant}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 700 })
        await mountCard(page, variant)
        if (size) await page.evaluate((s) => { document.documentElement.dataset.textSize = s }, size)
        await expect(page.locator('caribou-status-quote .acct')).toBeVisible()
        // Every box inside the card ends inside the screen.
        const wide = await page.evaluate((limit) => {
          const out: string[] = []
          const walk = (root: ParentNode) => {
            for (const el of root.querySelectorAll<HTMLElement>('*')) {
              const r = el.getBoundingClientRect()
              if (r.width > 1 && r.right > limit + 0.5) out.push(`${el.tagName}.${el.className} ${Math.round(r.right)}`)
              if (el.shadowRoot) walk(el.shadowRoot)
            }
          }
          walk(document.querySelector('caribou-status-card')!.shadowRoot!)
          return { out, page: document.documentElement.scrollWidth }
        }, width)
        expect(wide).toEqual({ out: [], page: width })
      })
    }
  }
}
