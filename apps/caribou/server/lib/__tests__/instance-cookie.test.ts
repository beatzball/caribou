// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { getInstance, setInstance, clearInstance } from '../instance-cookie.js'
import { cookieHeader, cookieSet, mockEvent as eventOf } from '../../../tests/unit/_event.js'

const mockEvent = (cookies: Record<string, string>) => eventOf(cookieHeader(cookies))

const REGISTERED_KEYS = [
  'apps:mastodon.social:https://caribou.local',
]
const storage = {
  async getKeys(prefix?: string): Promise<string[]> {
    return prefix ? REGISTERED_KEYS.filter((k) => k.startsWith(prefix)) : REGISTERED_KEYS
  },
}
const deps = { storage }

describe('getInstance — SSRF amplification mitigation', () => {
  it('returns the hostname when cookie is registered', async () => {
    const event = mockEvent({ 'caribou.instance': 'mastodon.social' })
    expect(await getInstance(event, deps)).toBe('mastodon.social')
  })

  it('returns undefined when cookie is missing', async () => {
    const event = mockEvent({})
    expect(await getInstance(event, deps)).toBeUndefined()
  })

  it('rejects unregistered hostname (registry membership filter)', async () => {
    const event = mockEvent({ 'caribou.instance': 'evil.com' })
    expect(await getInstance(event, deps)).toBeUndefined()
  })

  it('rejects 169.254.169.254 (format check before registry)', async () => {
    const event = mockEvent({ 'caribou.instance': '169.254.169.254' })
    expect(await getInstance(event, deps)).toBeUndefined()
  })

  it('rejects localhost (no dot)', async () => {
    const event = mockEvent({ 'caribou.instance': 'localhost' })
    expect(await getInstance(event, deps)).toBeUndefined()
  })

  it('rejects IPv6 literals', async () => {
    const event = mockEvent({ 'caribou.instance': '[::1]' })
    expect(await getInstance(event, deps)).toBeUndefined()
  })

  it('rejects embedded \\r\\n', async () => {
    const event = mockEvent({ 'caribou.instance': 'a.com%0d%0aevil' })
    expect(await getInstance(event, deps)).toBeUndefined()
  })

  it('rejects userinfo (@)', async () => {
    const event = mockEvent({ 'caribou.instance': 'user@evil.com' })
    expect(await getInstance(event, deps)).toBeUndefined()
  })

  it('rejects host:port form', async () => {
    const event = mockEvent({ 'caribou.instance': 'mastodon.social:8080' })
    expect(await getInstance(event, deps)).toBeUndefined()
  })

  it('rejects empty cookie value', async () => {
    const event = mockEvent({ 'caribou.instance': '' })
    expect(await getInstance(event, deps)).toBeUndefined()
  })

  it('accepts a hostname registered under a different origin (dev port changes)', async () => {
    const storageMultiOrigin = {
      async getKeys(prefix?: string): Promise<string[]> {
        const keys = ['apps:fosstodon.org:http://localhost:3001']
        return prefix ? keys.filter((k) => k.startsWith(prefix)) : keys
      },
    }
    const event = mockEvent({ 'caribou.instance': 'fosstodon.org' })
    expect(await getInstance(event, { storage: storageMultiOrigin })).toBe('fosstodon.org')
  })
})

describe('setInstance / clearInstance', () => {
  it('setInstance sets a Secure HttpOnly SameSite=Lax cookie with one-year max-age', () => {
    const event = mockEvent({})
    setInstance(event, 'mastodon.social')
    const cookie = cookieSet(event, 'caribou.instance')
    expect(cookie).toMatch(/^caribou\.instance=mastodon\.social/)
    expect(cookie).toMatch(/Secure/i)
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Lax/i)
    expect(cookie).toMatch(/Max-Age=31536000/)
  })

  it('clearInstance sets max-age=0', () => {
    const event = mockEvent({})
    clearInstance(event)
    const cookie = cookieSet(event, 'caribou.instance')
    expect(cookie).toMatch(/Max-Age=0/)
  })
})
