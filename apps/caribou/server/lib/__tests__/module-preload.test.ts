// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { H3Event } from 'h3'
import { modulePreloads, withModulePreloads } from '../module-preload.js'

const CHUNKS = { 'pages/local.ts': ['assets/app-main-1.js', 'assets/local-2.js'], 'pages/@[handle].ts': ['assets/h-3.js'] }
const LINKS = '<link rel="modulepreload" href="/_litro/assets/app-main-1.js"><link rel="modulepreload" href="/_litro/assets/local-2.js">'
const event = (accept: string) => ({ node: { req: { headers: { accept } } } }) as unknown as H3Event
const page = (data: Record<string, unknown>) => ({ pageData: { __litroPageData: true, fetcher: async () => data } })
const run = async (module: Record<string, unknown>, accept: string) =>
  (module.pageData as { fetcher: (e: H3Event) => Promise<unknown> }).fetcher(event(accept))

describe('module preloads', () => {
  afterEach(() => { vi.unstubAllEnvs() })

  it('prints a link per script of the page file, wherever the build ran', () => {
    expect(modulePreloads('/repo/apps/caribou/pages/local.ts', CHUNKS)).toBe(LINKS)
    expect(modulePreloads('/x/pages/@[handle].ts', CHUNKS)).toContain('/_litro/assets/h-3.js')
    expect(modulePreloads('/x/pages/other.ts', CHUNKS)).toBe('')
  })

  it('adds the links to the HTML of the page, before its own body script', async () => {
    const module = withModulePreloads(page({ a: 1, bodyScript: '<script>1</script>' }), '/x/pages/local.ts', CHUNKS)
    expect(await run(module, 'text/html')).toEqual({ a: 1, bodyScript: `${LINKS}<script>1</script>` })
  })

  it('leaves the data of a client-side navigation alone', async () => {
    const module = withModulePreloads(page({ a: 1 }), '/x/pages/local.ts', CHUNKS)
    expect(await run(module, 'application/json')).toEqual({ a: 1 })
  })

  it('leaves a page without data or without known scripts as it is', () => {
    const plain = { x: 1 }
    expect(withModulePreloads(plain, '/x/pages/local.ts', CHUNKS)).toBe(plain)
    const other = page({})
    expect(withModulePreloads(other, '/x/pages/other.ts', CHUNKS)).toBe(other)
  })

  it('adds nothing in `litro dev`, where the chunks are not the ones served', () => {
    vi.stubEnv('LITRO_DEV', 'true')
    const module = page({})
    expect(withModulePreloads(module, '/x/pages/local.ts', CHUNKS)).toBe(module)
  })
})
