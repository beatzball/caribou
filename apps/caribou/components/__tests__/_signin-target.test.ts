import { describe, expect, it } from 'vitest'
import { readSigninTarget, settleTarget } from '../_signin-target.js'

const mastodon = (server: string) => ({ kind: 'mastodon', server })
const bluesky = (account: string) => ({ kind: 'bluesky', account })
const unclear = (host: string, url = false) => ({ kind: 'unclear', host, url })

describe('readSigninTarget', () => {
  it.each([
    ['@alice@example.social', mastodon('example.social')],
    ['alice@example.social', mastodon('example.social')],
    [' @Alice@Example.Social. ', mastodon('example.social')],
    ['@alice@bücher.example', mastodon('bücher.example')],
    ['https://example.social/@alice', mastodon('example.social')],
    ['https://example.social/@alice/123', mastodon('example.social')],
    ['alice.bsky.social', bluesky('alice.bsky.social')],
    ['@alice.example.com', bluesky('alice.example.com')],
    ['\u202a@alice.example.com\u202c', bluesky('alice.example.com')],
    ['did:plc:aliceaaaaaaaaaaaaaaaaaaa', bluesky('did:plc:aliceaaaaaaaaaaaaaaaaaaa')],
    ['https://bsky.app/profile/alice.example.com', bluesky('alice.example.com')],
    ['https://bsky.app/profile/alice.example.com?ref=x#y', bluesky('alice.example.com')],
    ['https://pds.example.com:8443', bluesky('https://pds.example.com:8443')],
    ['https://PDS.example.com:8443/', bluesky('https://pds.example.com:8443')],
    ['https://bsky.app/profile/did:plc:abc', bluesky('did:plc:abc')],
  ])('%j is clear', (text, target) => expect(readSigninTarget(text)).toEqual(target))

  it.each([
    ['example.social', unclear('example.social')],
    ['example.social/', unclear('example.social')],
    ['https://example.social/', unclear('example.social', true)],
  ])('%j can be both', (text, target) => expect(readSigninTarget(text)).toEqual(target))

  it.each(['alice', '@alice', '@alice@', '@alice@example', 'example.', 'a b.example', 'x@y@example.social', 'https://', 'example.social/about', '.', '@'])(
    '%j is not enough', (text) => expect(readSigninTarget(text)).toEqual({ kind: 'incomplete' }))

  it.each(['', '  ', '\u200b'])('%j is empty', (text) => expect(readSigninTarget(text)).toEqual({ kind: 'empty' }))
})

describe('settleTarget', () => {
  it('takes the answer for an unclear text only', () => {
    expect(settleTarget(readSigninTarget('example.social'), null)).toEqual(unclear('example.social'))
    expect(settleTarget(readSigninTarget('example.social'), 'mastodon')).toEqual(mastodon('example.social'))
    expect(settleTarget(readSigninTarget('example.social'), 'bluesky')).toEqual(bluesky('example.social'))
    expect(settleTarget(readSigninTarget('https://pds.example.com'), 'bluesky')).toEqual(bluesky('pds.example.com'))
    expect(settleTarget(readSigninTarget('https://pds.example.com'), 'bluesky-server')).toEqual(bluesky('https://pds.example.com'))
    expect(settleTarget(readSigninTarget('@alice@example.social'), 'bluesky')).toEqual(mastodon('example.social'))
  })
})
