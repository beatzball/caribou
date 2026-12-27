// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { JSDOM } from 'jsdom'
import { buildShell } from '@beatzball/litro/runtime/shell.js'

// Litro writes the page data here. It must escape each `<` that can change
// where the element ends.
const VALUES = ['</script>', '</SCRIPT >', '<!--', '<!--<script>', '<b>&amp;</b>', 'a < b', '\\u003c', '\u2028']

describe('page data in the HTML shell', () => {
  const data = { names: VALUES, '<key>': { nested: VALUES.join('') } }
  const { head, foot } = buildShell('page-x', '', { serverDataJson: JSON.stringify(data) })

  it('has nothing in the data element that can end it early', () => {
    const open = '<script type="application/json" id="__litro_data__">'
    const from = head.indexOf(open) + open.length
    expect(from).toBeGreaterThan(open.length)
    const text = head.slice(from, head.indexOf('</script>', from))
    expect(text).not.toMatch(/<(?:!--|\/?script)/i)
    expect(JSON.parse(text)).toEqual(data)
  })

  it('reads back equal, and the rest of the page is parsed', () => {
    const { document } = new JSDOM(`${head}<page-x></page-x>${foot}`).window
    expect(JSON.parse(document.getElementById('__litro_data__')!.textContent!)).toEqual(data)
    expect(document.querySelector('litro-outlet > page-x')).not.toBeNull()
  })
})
