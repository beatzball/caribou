// @vitest-environment node
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { PAGE_CSP, inlineScriptHashes, securityHeaders } from '../security-headers.js'
import { THEME_SCRIPT } from '../theme-head.js'

describe('securityHeaders', () => {
  it('sends the simple headers and lets only Caribou itself frame a page', () => {
    expect(securityHeaders(undefined)).toEqual({
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'content-security-policy': "frame-ancestors 'self'",
    })
  })

  it.each([undefined, '', 'http://localhost:3000', 'caribou.zz'])('asks for no https when the site is at %j', (origin) => {
    expect(securityHeaders(origin)).not.toHaveProperty('strict-transport-security')
  })

  it('asks for https on this host name only', () => {
    expect(securityHeaders(' https://caribou.zz')['strict-transport-security']).toBe('max-age=2592000')
  })
})

describe('PAGE_CSP', () => {
  const hash = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`

  it('allows inline scripts by hash only', () => {
    const scripts = PAGE_CSP.split('; ').find((d) => d.startsWith('script-src '))!
    expect(scripts).toContain(hash(THEME_SCRIPT))
    expect(scripts).not.toMatch(/unsafe|https:|data:|blob:/)
  })

  it('lets only Caribou itself frame a page, as the enforced header does', () => {
    expect(PAGE_CSP.split('; ')).toContain("frame-ancestors 'self'")
  })

  it('hashes each inline script once, and no JSON block or module', () => {
    expect(inlineScriptHashes('<script>a()</script><script type="application/json">{}</script><script type="module" src="/x"></script><script>a()</script>'))
      .toEqual([hash('a()')])
  })
})
