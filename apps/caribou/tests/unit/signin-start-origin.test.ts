// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { mockEvent } from './_event.js'
import { resolveOrigin } from '../../server/lib/public-origin.js'

const fakeEvent = (host: string, proto = 'http') =>
  mockEvent({ host, 'x-forwarded-proto': proto }, '/api/signin/start')

describe('resolveOrigin', () => {
  const original = process.env.PUBLIC_BASE_URL
  afterEach(() => {
    if (original === undefined) delete process.env.PUBLIC_BASE_URL
    else process.env.PUBLIC_BASE_URL = original
  })

  it('falls back to request URL when PUBLIC_BASE_URL is unset', () => {
    delete process.env.PUBLIC_BASE_URL
    expect(resolveOrigin(fakeEvent('127.0.0.1:3000'))).toBe('http://127.0.0.1:3000')
  })

  it('is https when the proxy says so, and never the host that the proxy names', () => {
    delete process.env.PUBLIC_BASE_URL
    expect(resolveOrigin(fakeEvent('caribou.example', 'https'))).toBe('https://caribou.example')
    expect(resolveOrigin(fakeEvent('caribou.example', 'javascript'))).toBe('http://caribou.example')
    expect(resolveOrigin(mockEvent({ host: 'caribou.example', 'x-forwarded-host': 'evil.example' }))).toBe('http://caribou.example')
  })

  it('keeps a port that https does not imply', () => {
    delete process.env.PUBLIC_BASE_URL
    expect(resolveOrigin(fakeEvent('caribou.example:80', 'https'))).toBe('https://caribou.example:80')
    expect(resolveOrigin(fakeEvent('caribou.example:443', 'https'))).toBe('https://caribou.example')
  })

  it('uses PUBLIC_BASE_URL when set, ignoring the request Host', () => {
    process.env.PUBLIC_BASE_URL = 'https://caribou.quest'
    expect(resolveOrigin(fakeEvent('evil.example'))).toBe('https://caribou.quest')
  })

  it('strips a trailing slash from PUBLIC_BASE_URL', () => {
    process.env.PUBLIC_BASE_URL = 'https://caribou.quest/'
    expect(resolveOrigin(fakeEvent('caribou.quest'))).toBe('https://caribou.quest')
  })

  it('treats blank PUBLIC_BASE_URL as unset', () => {
    process.env.PUBLIC_BASE_URL = '   '
    expect(resolveOrigin(fakeEvent('127.0.0.1:3000'))).toBe('http://127.0.0.1:3000')
  })
})
