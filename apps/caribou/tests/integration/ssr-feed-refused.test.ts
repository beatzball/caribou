// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { html } from 'lit'
import { ssr } from './_ssr.js'
import '../../pages/local.js'
import '../../pages/public.js'
import '../../pages/tags/[tag].js'

const data = { kind: 'refused', needsToken: true, shell: { instance: 'refuses.example', source: 'cookie' }, tag: 'cats' } as never

describe('a feed that needs a sign-in, as the server renders it', () => {
  it.each([
    ['local', () => html`<page-local .serverData=${data}></page-local>`],
    ['public', () => html`<page-public .serverData=${data}></page-public>`],
    ['tag', () => html`<page-tags-tag .serverData=${data}></page-tags-tag>`],
  ])('%s: the loading text, and the reason for a reader without JavaScript', async (_name, page) => {
    // Without Lit's part markers.
    const out = (await ssr(page())).replace(/<!--.*?-->/g, '')
    expect(out).toContain('Loading…')
    expect(out).toMatch(/<p class="refused no-js">This server shows the feed only to people who are signed in\./)
    expect(out).not.toContain('<caribou-timeline')
    expect(out).not.toContain("Couldn't load")
  })
})
