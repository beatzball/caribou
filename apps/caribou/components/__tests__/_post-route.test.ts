import { describe, expect, it } from 'vitest'
import { handleParts, isAuthor, isPostBy, isWholePost, originParam, postIdOn } from '../_post-route.js'

describe('isAuthor compares the full account', () => {
  it.each([
    ['carol@b.example', 'carol', 'b.example', true],
    ['@carol@b.example', 'carol@b.example', 'a.example', true],
    ['Carol@B.example', 'carol@b.EXAMPLE', 'a.example', true],
    ['carol@bücher.example', 'carol@xn--bcher-kva.example', 'a.example', true],
    ['carol', 'carol', 'a.example', true],
    ['carol@b.example', 'carol', 'a.example', false],
    ['carol@b.example', 'carol@c.example', 'a.example', false],
    ['carol@b.example', 'mallory', 'b.example', false],
    ['carol', 'carol@b.example', 'a.example', false],
    ['carol@', 'carol', '', false],
    ['', '', 'a.example', false],
  ])('%s, %s from %s: %s', (handle, acct, server, is) => {
    expect(isAuthor(handle, acct, server)).toBe(is)
  })
})

describe('the ids of an address', () => {
  it('the author\'s server knows the post by `origin`, every other one by the path id', () => {
    const address = { handle: 'carol@b.example', statusId: '99', origin: '7' }
    expect(postIdOn('B.example', address)).toBe('7')
    expect(postIdOn('a.example', address)).toBe('99')
    expect(postIdOn('b.example', { ...address, origin: null })).toBe('99')
    expect(postIdOn('a.example', { ...address, handle: 'carol' })).toBe('99')
  })

  it('takes digits only', () => {
    expect(originParam('123')).toBe('123')
    for (const bad of ['', '1a', ' 1', '1/2', '-1', '1'.repeat(31), ['1'], 1, null, undefined]) expect(originParam(bad)).toBeNull()
  })

  it('reads the host as a server name, and refuses what is not one', () => {
    expect(handleParts('carol@b.example')).toEqual({ name: 'carol', host: 'b.example' })
    expect(handleParts('carol')).toEqual({ name: 'carol', host: '' })
    expect(handleParts('@carol@B.example.')).toEqual({ name: 'carol', host: 'b.example' })
    expect(handleParts('did:plc:abc')).toEqual({ name: 'did:plc:abc', host: '' })
    for (const bad of ['carol@a b', 'carol@a@b', '@carol@a@b', 'carol@b/x', 'carol@b/@a', 'carol@b?x', 'carol@b#x', 'carol@b\\x',
      'carol@b:1', 'carol@b%2F', 'carol%40a@b', 'carol/x@b', 'carol@', '@@b', '@', '']) expect(handleParts(bad), bad).toBeNull()
  })
})

describe('a post as any server may send it', () => {
  const post = (over: object = {}) => ({ id: '7', createdAt: 'x', content: '', account: { acct: 'carol' }, ...over })

  it('is whole when a card can draw it', () => {
    for (const ok of [{}, { emojis: [], poll: null, quote: null }, { quote: { state: 'accepted', quotedStatus: post() } },
      { quote: { state: 'accepted', quotedStatusId: '1' } }, { reblog: post() }]) expect(isWholePost(post(ok))).toBe(true)
    for (const bad of [{ id: '' }, { id: '\ud800' }, { account: 'carol' }, { content: 1 }, { emojis: {} }, { tags: ['x'] },
      { card: 'x' }, { reblog: {} }]) expect(isWholePost(post(bad)), JSON.stringify(bad)).toBe(false)
    for (const bad of [null, undefined, 'x', [], [post()]]) expect(isWholePost(bad)).toBe(false)
  })

  it('is the one asked for only when it is no boost', () => {
    expect(isPostBy('carol@b.example', post() as never, 'b.example')).toBe(true)
    expect(isPostBy('carol@b.example', post({ reblog: post() }) as never, 'b.example')).toBe(false)
  })
})
