import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PAGE_KINDS, pageKind, SOURCES, sourceOf } from '../_visit-kinds.js'

describe('pageKind', () => {
  it.each([
    ['/', 'front'], ['/home', 'home'], ['/search', 'search'], ['/settings/moderation', 'settings'],
    ['/@alice@example.social', 'profile'], ['/@alice.example.com/followers', 'follows'], ['/@alice/123', 'post'],
    ['/tags/cats', 'tag'], ['/lists', 'lists'], ['/lists/9', 'lists'], ['/blog/hello-world', 'blog'],
    ['/signin/bluesky', null], ['/no-such-page', null], ['/@alice/1/2', null],
  ])('%s is %s', (path, kind) => { expect(pageKind(path)).toBe(kind) })

  it('names every page of the app but the sign-in step, with a word from the list', () => {
    const files = readdirSync(join(__dirname, '../../pages'), { recursive: true, encoding: 'utf8' })
    const paths = files.filter((f) => f.endsWith('.ts') && !f.includes('__tests__'))
      .map((f) => `/${f}`.replace(/\.ts$/, '').replace(/\/index$/, '') || '/')
      .filter((f) => !f.includes('[...') && !f.startsWith('/signin'))
    expect(paths.length).toBeGreaterThan(15)
    for (const path of paths) expect(PAGE_KINDS, path).toContain(pageKind(path.replace(/\[\w+\]/g, 'x')))
  })
})

describe('sourceOf', () => {
  it.each([
    ['https://bsky.app/', 'bluesky'], ['https://mastodon.social/', 'mastodon'], ['https://www.google.co.uk/', 'search-engine'],
    ['https://example.com/secret?q=1', 'other'], ['https://notbsky.app/', 'other'], ['https://caribou.example/@alice', null], ['', null],
  ])('%s is %s', (referrer, source) => {
    expect(sourceOf(referrer, 'caribou.example')).toBe(source)
    if (source) expect(SOURCES).toContain(source)
  })
})
