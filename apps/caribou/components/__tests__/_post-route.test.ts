import { describe, expect, it } from 'vitest'
import { handleParts, isAuthor, originParam, postIdOn } from '../_post-route.js'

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

  it('a host that is not one is empty', () => {
    expect(handleParts('carol@b.example')).toEqual({ name: 'carol', host: 'b.example' })
    expect(handleParts('carol')).toEqual({ name: 'carol', host: '' })
    expect(handleParts('carol@a b')).toEqual({ name: 'carol', host: '' })
  })
})
