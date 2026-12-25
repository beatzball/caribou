// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const ask = vi.hoisted(() => vi.fn())
const resolve = vi.hoisted(() => vi.fn())
vi.mock('../upstream-fetch.js', async (original) => ({ ...await original<object>(), fetchUpstream: ask }))
vi.mock('../handle-resolver.js', async (original) => ({ ...await original<object>(), getHandleResolver: () => ({ resolve }) }))
import { checkSigninName } from '../signin-check.js'

const reply = (status: number, body: unknown = {}) => ({ status, ok: status === 200, retryAfter: null, body: JSON.stringify(body) })
const asked = () => ask.mock.calls.map(([url]) => url)

beforeEach(() => {
  ask.mockReset().mockResolvedValue(reply(404))
  resolve.mockReset().mockResolvedValue(null)
})

describe('checkSigninName', () => {
  it('a Mastodon server, by its instance data; an old one by v1', async () => {
    ask.mockResolvedValueOnce(reply(200, { domain: 'home.zz' }))
    expect(await checkSigninName('Home.zz')).toEqual({ mastodon: true, bluesky: false })
    expect(asked()).toEqual(['https://home.zz/api/v2/instance'])
    ask.mockResolvedValueOnce(reply(404)).mockResolvedValueOnce(reply(200, { uri: 'home.zz' }))
    expect(await checkSigninName('home.zz')).toEqual({ mastodon: true, bluesky: false })
  })

  it('a Bluesky handle, and a name that is both', async () => {
    resolve.mockResolvedValue('did:plc:x')
    expect(await checkSigninName('alice.zz')).toEqual({ mastodon: false, bluesky: true })
    ask.mockResolvedValue(reply(200, { domain: 'alice.zz' }))
    expect(await checkSigninName('alice.zz')).toEqual({ mastodon: true, bluesky: true })
  })

  it.each([
    ['another site', () => Promise.resolve(reply(200, { hello: 1 }))],
    ['no object', () => Promise.resolve(reply(200, null))],
    ['a page', () => Promise.resolve({ ...reply(200), body: '<html>' })],
    ['a failure', () => Promise.reject(new Error('down'))],
    ['a refusal', () => Promise.resolve(reply(403))],
  ])('%s is not a Mastodon server', async (_name, answer) => {
    ask.mockImplementation(answer)
    resolve.mockRejectedValue(new Error('busy'))
    expect(await checkSigninName('home.zz')).toEqual({ mastodon: false, bluesky: false })
  })

  it.each(['127.0.0.1', 'localhost', 'home.zz/x', 'a@home.zz', 'printer.local', ''])('%j: asks nobody', async (name) => {
    expect(await checkSigninName(name)).toBeNull()
    expect(ask).not.toHaveBeenCalled()
    expect(resolve).not.toHaveBeenCalled()
  })
})
