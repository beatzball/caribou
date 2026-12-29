// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import type { H3Event } from 'nitro/h3'
import { cookieSet, mockEvent as eventOf } from '../../../tests/unit/_event.js'
import { clearSigninCookie, readSigninCookie, setSigninCookie } from '../signin-binding.js'

const mockEvent = (headers: Record<string, string> = {}) => eventOf(headers, '/api/signin/start', 'POST')

const setCookie = (e: H3Event) => cookieSet(e, 'caribou.signin') ?? ''

afterEach(() => { delete process.env.PUBLIC_BASE_URL })

describe('the sign-in cookie', () => {
  it('is HttpOnly, SameSite=Lax, short-lived, on /api/signin only, Secure on https', () => {
    process.env.PUBLIC_BASE_URL = 'https://caribou.quest'
    const e = mockEvent()
    setSigninCookie(e, 'N1')
    const c = setCookie(e)
    expect(c).toMatch(/^caribou\.signin=N1;/)
    expect(c).toMatch(/; HttpOnly/i)
    expect(c).toMatch(/; SameSite=Lax/i)
    expect(c).toMatch(/; Path=\/api\/signin(;|$)/)
    expect(c).toMatch(/; Max-Age=600(;|$)/)
    expect(c).toMatch(/; Secure/i)
  })

  it('is not Secure on a plain-http site (development)', () => {
    const e = mockEvent()
    setSigninCookie(e, 'N1')
    expect(setCookie(e)).not.toMatch(/Secure/i)
  })

  it('is read from the request and cleared on the same path', () => {
    expect(readSigninCookie(mockEvent({ cookie: 'a=b; caribou.signin=N2' }))).toBe('N2')
    expect(readSigninCookie(mockEvent())).toBeUndefined()
    const e = mockEvent()
    clearSigninCookie(e)
    expect(setCookie(e)).toMatch(/^caribou\.signin=;.*Max-Age=0.*Path=\/api\/signin/)
  })
})
