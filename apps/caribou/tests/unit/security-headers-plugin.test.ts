// @vitest-environment node
import { createError, H3, setResponseHeader } from 'nitro/h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import plugin from '../../server/plugins/security-headers.js'

type OnRequest = NonNullable<NonNullable<ConstructorParameters<typeof H3>[0]>['onRequest']>

function app(): H3 {
  let onRequest: OnRequest = () => {}
  const nitroApp = { hooks: { hook: (name: string, fn: OnRequest) => { if (name === 'request') onRequest = fn } } }
  void plugin(nitroApp as unknown as Parameters<typeof plugin>[0])
  return new H3({ onRequest })
    .get('/ok', () => 'ok')
    .get('/own', (event) => { setResponseHeader(event, 'referrer-policy', 'no-referrer'); return 'ok' })
    .get('/fails', () => { throw createError({ status: 403, message: 'no' }) })
}

describe('the security headers plugin', () => {
  afterEach(() => { vi.unstubAllEnvs() })

  it.each([['/ok', 200], ['/fails', 403], ['/missing', 404]])('sends them with %s (%i)', async (path, status) => {
    vi.stubEnv('PUBLIC_BASE_URL', 'https://caribou.example')
    const res = await app().request(path)
    expect(res.status).toBe(status)
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('content-security-policy')).toBe("frame-ancestors 'self'")
    expect(res.headers.get('strict-transport-security')).toBe('max-age=2592000')
    expect(res.headers.get('cache-control')).toBe(status === 200 ? null : 'no-cache')
  })

  it('leaves the own value of a route', async () => {
    expect((await app().request('/own')).headers.get('referrer-policy')).toBe('no-referrer')
  })
})
