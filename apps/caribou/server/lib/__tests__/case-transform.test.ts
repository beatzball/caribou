import { expect, it } from 'vitest'
import { camelizeKeysDeep } from '../case-transform.js'

it('camelizes every level, and drops a field that only Caribou may set', () => {
  expect(camelizeKeysDeep({ created_at: 'x', bluesky: { uri: 'at://x' }, reblog: { display_name: 'y', bluesky: 1 }, list: [{ bluesky: 1, a_b: 2 }] }))
    .toEqual({ createdAt: 'x', reblog: { displayName: 'y' }, list: [{ aB: 2 }] })
})
