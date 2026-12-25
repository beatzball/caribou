// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { html } from 'lit'
import { ssr } from './_ssr.js'
import '../../components/caribou-picture.js'
import '../../components/caribou-ridge.js'
import { PICTURES } from '../../components/_picture-art.js'
import { picture, type PictureName } from '../../components/_picture.js'

describe('caribou-picture, server-rendered', () => {
  it.each(Object.keys(PICTURES) as PictureName[])('%s: hidden from screen readers, and every part it uses is in it', async (name) => {
    const out = await ssr(picture(name))
    expect(out).toMatch(/^(<!--.*?-->)*<caribou-picture[^>]* aria-hidden="true"/)
    const used = [...out.matchAll(/(?:href="|url\()#([\w-]+)/g)].map((m) => m[1]!)
    expect(used.length).toBeGreaterThan(0)
    for (const id of used) expect(out, id).toContain(`id="${id}"`)
    // Nothing in it moves or speaks.
    expect(out).not.toMatch(/<(text|title|animate)|animation|@keyframes/)
  })

  it('an unknown name shows nothing', async () => {
    expect(await ssr(html`<caribou-picture name="constructor"></caribou-picture>`)).not.toContain('<svg')
  })
})

describe('caribou-ridge, server-rendered', () => {
  it('has the whole scene, hidden from screen readers, standing still, the button hidden', async () => {
    const out = (await ssr(html`<caribou-ridge><p>words</p></caribou-ridge>`)).replace(/<style>[\s\S]*?<\/style>/g, '')
    expect(out).toMatch(/<div class="scene\s*" aria-hidden="true">/)
    const used = [...out.matchAll(/(?:href="|url\()#([\w-]+)/g)].map((m) => m[1]!)
    expect(used.length).toBeGreaterThan(20)
    for (const id of used) expect(out, id).toContain(`id="${id}"`)
    // The Stop button works only with JavaScript.
    expect(out).toMatch(/<caribou-button[^>]* hidden[^>]*>/)
  })
})
