// @vitest-environment node
import { createServer, get, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { createApp, toNodeListener } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPageHandler } from '@beatzball/litro/runtime/create-page-handler.js'

// How Litro sends a page: `patches/` makes it join the rendered strings into
// pieces. A real server and a real client, with the render replaced.
const KB = 1024
const OPEN = '<litro-outlet id="_litro_main" tabindex="-1">\n'
const FOOT = '</html>\n'

let server: Server | undefined
let writes: Buffer[]

async function serve(render: () => AsyncIterable<string>): Promise<string> {
  const app = createApp()
  app.use(createPageHandler({
    route: { path: '/', filePath: 'x', componentTag: 'page-x', isDynamic: false, isCatchAll: false },
    pageModule: {},
    adapter: { name: 'lit', renderPage: render, getHeadScripts: () => '', needsDSDPolyfill: false } as never,
  }))
  const listener = toNodeListener(app)
  server = createServer((req, res) => {
    const write = res.write.bind(res) as (...args: unknown[]) => boolean
    res.write = ((chunk: string | Buffer, ...rest: unknown[]) => {
      writes.push(Buffer.from(chunk as string))
      return write(chunk, ...rest)
    }) as typeof res.write
    void listener(req, res)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
}

async function open(url: string): Promise<IncomingMessage> {
  const [res] = await once(get(url, { agent: false }), 'response') as [IncomingMessage]
  return res
}

/** The text between the shell's head and foot. */
const content = (html: string): string => {
  expect(html.endsWith(FOOT)).toBe(true)
  return html.slice(html.indexOf(OPEN) + OPEN.length, html.lastIndexOf('</litro-outlet>'))
}

beforeEach(() => { writes = [] })
afterEach(() => {
  server?.closeAllConnections()
  server?.close()
  server = undefined
  vi.restoreAllMocks()
})

describe('the pieces of a streamed page', () => {
  it('joins small strings into pieces of 16 to 64 KB', async () => {
    const strings = Array.from({ length: 20_000 }, (_, i) => `<i>${i}</i>`)
    const url = await serve(async function* () { yield* strings })
    expect(content(await (await fetch(url)).text())).toBe(strings.join(''))
    const middle = writes.slice(1, -1)
    expect(middle.length).toBeGreaterThan(1)
    for (const piece of middle) {
      expect(piece.length).toBeGreaterThanOrEqual(16 * KB)
      expect(piece.length).toBeLessThanOrEqual(64 * KB)
    }
  })

  it('sends the head at once, alone, before the first rendered string', async () => {
    let go!: () => void
    const gate = new Promise<void>((r) => { go = r })
    const url = await serve(async function* () { await gate; yield 'late' })
    const res = await open(url)
    const [first] = await once(res, 'data') as [Buffer]
    expect(first.toString().startsWith('<!DOCTYPE html>')).toBe(true)
    go()
    for await (const _ of res);
    expect(writes[0]!.toString().endsWith(OPEN)).toBe(true)
  })

  it('does not hold ready text while the render waits', async () => {
    let go!: () => void
    const gate = new Promise<void>((r) => { go = r })
    const url = await serve(async function* () { yield 'ready-1 '; yield 'ready-2'; await gate; yield ' last' })
    const res = await open(url)
    let text = ''
    res.setEncoding('utf8').on('data', (d) => { text += d })
    await vi.waitFor(() => expect(text).toContain('ready-1 ready-2'))
    expect(text).not.toContain('last')
    go()
    await once(res, 'end')
    expect(content(text)).toBe('ready-1 ready-2 last')
  })

  it('keeps multi-byte characters whole', async () => {
    // One, two, three and four bytes, so piece ends fall at every offset.
    const strings = Array.from({ length: 30_000 }, (_, i) => ['a', 'é', 'م', '語', '👩‍👩‍👧', '𝒳'][i % 6]!)
    const url = await serve(async function* () { yield* strings })
    expect(content(await (await fetch(url)).text())).toBe(strings.join(''))
    for (const piece of writes) {
      expect(() => new TextDecoder('utf-8', { fatal: true }).decode(piece)).not.toThrow()
    }
  })

  it('stops the render while the client does not read, then sends the rest', async () => {
    const total = 60_000
    const string = 'x'.repeat(KB)
    let made = 0
    const url = await serve(async function* () { while (made < total) { made++; yield string } })
    const res = await open(url)
    res.pause()
    let seen = -1
    await vi.waitFor(() => {
      const before = seen
      seen = made
      expect(made).toBe(before)
    }, { timeout: 5000, interval: 100 })
    expect(made).toBeLessThan(total / 2)
    let bytes = 0
    for await (const chunk of res) bytes += (chunk as Buffer).length
    expect(made).toBe(total)
    expect(bytes).toBeGreaterThan(total * KB)
  })

  it('sends what was rendered before an error, then ends the response', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const strings = Array.from({ length: 200_000 }, (_, i) => `${i},`)
    const url = await serve(async function* () { yield* strings; throw new Error('render broke') })
    const res = await open(url)
    // A slow reader, so the server still holds text when the render fails.
    await sleep(100)
    let text = ''
    for await (const chunk of res.setEncoding('utf8')) text += chunk
    expect(res.complete).toBe(true)
    expect(text.slice(text.indexOf(OPEN) + OPEN.length)).toBe(strings.join(''))
    expect(warn).toHaveBeenCalledOnce()
  })

  it.each([
    ['while it sends', 0],
    ['while the render waits', 20],
  ])('ends the render when the client goes away %s', async (_, wait) => {
    let ended = false
    const url = await serve(async function* () {
      try {
        for (;;) { yield 'x'.repeat(KB); if (wait) await sleep(wait) }
      } finally { ended = true }
    })
    const res = await open(url)
    await once(res, 'data')
    res.on('error', () => {})
    res.destroy()
    await vi.waitFor(() => expect(ended).toBe(true))
  })
})
