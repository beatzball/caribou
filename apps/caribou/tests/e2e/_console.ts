import type { ConsoleMessage, Page } from '@playwright/test'
import { PAGE_CSP } from '../../server/lib/security-headers.js'

// WebKit prints this on every page, as an error, because the page policy
// has no address for reports. That is on purpose: a report would carry the
// address of the page a reader is on. The text has the whole policy in it, so
// no other message, and no other policy, is the same.
const NO_REPORT_ADDRESS = `The Content Security Policy '${PAGE_CSP}' was delivered in report-only mode, `
  + "but does not specify a 'report-to'; the policy will have no effect. Please either add a 'report-to' directive, "
  + "or deliver the policy via the 'Content-Security-Policy' header."

/**
 * Calls `listener` for each error in the console of `page`, except the one
 * above. Every spec that looks for console errors listens here.
 */
export function onConsoleError(page: Page, listener: (message: ConsoleMessage) => void): void {
  page.on('console', (m) => {
    if (m.type() === 'error' && m.text() !== NO_REPORT_ADDRESS) listener(m)
  })
}
