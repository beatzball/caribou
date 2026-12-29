// @vitest-environment node
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp, eventHandler, getQuery, setResponseStatus, toNodeListener, type H3Event } from 'nitro/h3'
import { pageStatus, withPageStatus } from '../page-status.js'
import { isMissing, pageError } from '../page-error.js'
import { UpstreamError } from '../upstream-cache.js'

describe('pageStatus', () => {
  it.each([
    [{ kind: 'ok' }, 200], [{ kind: 'auth-required' }, 200], [{ kind: 'refused' }, 200], [{ kind: 'deferred' }, 200],
    [{ kind: 'hidden' }, 200], [{ shell: {} }, 200], [null, 200],
    [{ kind: 'not-found' }, 404], [{ kind: 'error', missing: true }, 404], [{ kind: 'error' }, 502],
  ])('%j is a %i', (data, status) => { expect(pageStatus(data)).toBe(status) })
})

describe('pageError', () => {
  it('is not about a missing thing unless the page says so', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const err = new UpstreamError(404, null, 'https://e.com')
    expect(pageError('/x', 'e.com', err)).not.toHaveProperty('missing')
    expect(pageError('/x', 'e.com', err, true).missing).toBe(true)
    warn.mockRestore()
  })
})

describe('isMissing', () => {
  it.each([[404, true], [410, true], [401, false], [429, false], [500, false]])('a %i: %s', (status, missing) => {
    expect(isMissing(new UpstreamError(status, null, 'https://e.com'))).toBe(missing)
  })
  it('no answer: false', () => { expect(isMissing(new Error('timeout'))).toBe(false) })
})

describe('withPageStatus', () => {
  let server: Server
  let base: string
  const module = withPageStatus({ pageData: { __litroPageData: true, fetcher: async (event: H3Event) => {
    const { kind, own } = getQuery(event)
    if (own) setResponseStatus(event, Number(own))
    return { kind }
  } } }) as { pageData: { fetcher: (event: H3Event) => Promise<unknown> } }

  beforeAll(async () => {
    server = createServer(toNodeListener(createApp().use(eventHandler((event) => module.pageData.fetcher(event)))))
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterAll(() => new Promise<void>((r) => server.close(() => r())))

  it.each([
    ['ok', '', 200], ['error', '', 502], ['not-found', '', 404], ['error', '&own=404', 404],
  ])('a page with %s%s is a %i, and its JSON a 200 with the data', async (kind, own, status) => {
    const url = `${base}/?kind=${kind}${own}`
    expect((await fetch(url, { headers: { accept: 'text/html' } })).status).toBe(status)
    const json = await fetch(url, { headers: { accept: 'application/json' } })
    expect(json.status).toBe(200)
    expect(await json.json()).toEqual({ kind })
  })

  it('leaves a page without page data alone', () => {
    const plain = { default: 1 }
    expect(withPageStatus(plain)).toBe(plain)
  })
})
