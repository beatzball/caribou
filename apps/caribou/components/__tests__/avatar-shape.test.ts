import { describe, expect, it } from 'vitest'
import { render } from 'lit'
import type { Account } from '@beatzball/caribou-mastodon-client'
import { avatarShape } from '../_network.js'
import { renderAccountRow } from '../_account-row.js'
import { NETWORK_HEAD } from '../../server/lib/network-head.js'

const account = { id: '1', username: 'alice', acct: 'alice', displayName: 'Alice', avatar: 'a.png', avatarStatic: 'a.png' } as Account

describe('avatar shape', () => {
  it('is round for Bluesky and the default square for Mastodon', () => {
    expect(avatarShape({ bluesky: { did: 'did:plc:a' } })).toBe('round')
    expect(avatarShape({})).toBe('')
    expect(avatarShape(null)).toBe('')
  })

  it('marks an account row', () => {
    const box = document.createElement('ul')
    render(renderAccountRow(account, { host: 'one.example', signedIn: false }), box)
    expect(box.querySelector('img')!.className).toBe('avatar')
    render(renderAccountRow({ ...account, bluesky: { did: 'did:plc:a' } } as unknown as Account, { host: '', signedIn: false }), box)
    expect(box.querySelector('img')!.classList.contains('round')).toBe(true)
  })

  it('has the plate and its avatar shape in the head style, for the first paint', () => {
    expect(NETWORK_HEAD).toMatch(/data-network="mastodon"\]\{[^}]*--caribou-plate:flex/)
    expect(NETWORK_HEAD).toMatch(/data-network="bluesky"\]\{[^}]*--caribou-plate:flex;--caribou-plate-avatar:50%/)
  })
})
