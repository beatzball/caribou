import { createHash } from 'node:crypto'
import { setResponseHeader, type H3Event } from 'nitro/h3'
import { buildShell } from '@beatzball/litro/runtime/shell.js'
import { ACCENT_HEAD } from './accent-head.js'
import { NETWORK_HEAD } from './network-head.js'
import { PRESS_HEAD } from './press-head.js'
import { READER_VEIL_HEAD } from './reader-veil-head.js'
import { ROOT_FORWARD_HEAD } from './root-forward-head.js'
import { TEXT_SIZE_HEAD } from './text-size-head.js'
import { THEME_HEAD } from './theme-head.js'
import { TIMELINE_SPLASH_HEAD } from './timeline-splash-head.js'

// The security headers. README, "Security headers", has the reasons.

/**
 * For every response. A route that sets one of them itself wins (the sign-in
 * callback has a stricter policy). `origin` is the operator's own
 * (`PUBLIC_BASE_URL`): a server that is not on https must not ask for https.
 */
export function securityHeaders(origin: string | undefined): Record<string, string> {
  return {
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    // 'self', not 'none': Caribou may show its own pages side by side one day.
    'content-security-policy': "frame-ancestors 'self'",
    // 30 days, for this host name only: no `includeSubDomains`, no `preload`.
    ...(/^https:/i.test(origin?.trim() ?? '') ? { 'strict-transport-security': 'max-age=2592000' } : {}),
  }
}

/** The `'sha256-…'` sources of the inline scripts in `html`. A JSON block is data and needs none. */
export function inlineScriptHashes(html: string): string[] {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!)
  return [...new Set(scripts)].map((s) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`)
}

// Every inline script a page can have: Litro's own, which its shell prints,
// and the head scripts of `routes/[...].ts`. A new head script goes here too.
// Built from these constants only and never from a page as sent: a script
// that got into a page must not get a hash.
const SCRIPTS = buildShell('', '', {
  head: THEME_HEAD + ACCENT_HEAD + ROOT_FORWARD_HEAD + TIMELINE_SPLASH_HEAD + READER_VEIL_HEAD + TEXT_SIZE_HEAD
    + PRESS_HEAD + NETWORK_HEAD,
}).head

/** The policy of the app's pages. Sent as report-only: a browser reports what it would stop, and stops nothing. */
export const PAGE_CSP = [
  "default-src 'self'",
  `script-src 'self' ${inlineScriptHashes(SCRIPTS).join(' ')}`,
  // Declarative shadow roots bring a <style> for each component, and some
  // elements a style attribute.
  "style-src 'self' 'unsafe-inline'",
  // A reader's server, and the servers it takes media from, can be any host.
  // `blob:`: compose previews, hls.js's stream and its worker.
  "img-src 'self' https: data: blob:",
  "media-src 'self' https: blob:",
  "connect-src 'self' https:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  // No `frame-ancestors`: a browser ignores it in a report-only policy, and
  // WebKit says so on every page. The enforced header above has it.
].join('; ')

/** Every route that answers with an HTML page calls this. */
export function setPagePolicy(event: H3Event): void {
  // Not under `litro dev`: Vite adds scripts of its own.
  if (process.env.LITRO_DEV !== 'true') setResponseHeader(event, 'content-security-policy-report-only', PAGE_CSP)
}
