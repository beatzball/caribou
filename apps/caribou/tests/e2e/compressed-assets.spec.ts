import { get, type IncomingMessage } from 'node:http'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { expect, test } from '@playwright/test'

// The build writes a brotli and a gzip copy of each script, and the server
// picks one by Accept-Encoding. A plain request, because a browser hides the
// bytes that came over the wire.
const fetchRaw = (url: URL, encoding: string) => new Promise<{ res: IncomingMessage; body: Buffer }>((resolve, reject) => {
  get(url, { headers: { 'accept-encoding': encoding } }, (res) => {
    const parts: Buffer[] = []
    res.on('data', (d: Buffer) => parts.push(d)).on('end', () => resolve({ res, body: Buffer.concat(parts) })).on('error', reject)
  }).on('error', reject)
})

test('scripts are served compressed, brotli first', async ({ request, baseURL }) => {
  const entry = await (await request.get('/_litro/app.js')).text()
  const chunk = new URL(`/_litro/assets/${/app-main[\w-]*\.js/.exec(entry)![0]}`, baseURL)

  const plain = await fetchRaw(chunk, 'identity')
  expect(plain.res.headers['content-encoding']).toBeUndefined()

  for (const [accept, encoding, decode] of [
    ['gzip, deflate, br, zstd', 'br', brotliDecompressSync],
    ['gzip', 'gzip', gunzipSync],
  ] as const) {
    const { res, body } = await fetchRaw(chunk, accept)
    expect(res.headers['content-encoding']).toBe(encoding)
    expect(res.headers.vary).toContain('Accept-Encoding')
    expect(res.headers['content-type']).toContain('javascript')
    expect(res.headers['cache-control']).toContain('immutable')
    expect(body.length).toBeLessThan(plain.body.length)
    expect(decode(body).equals(plain.body)).toBe(true)
  }
})
