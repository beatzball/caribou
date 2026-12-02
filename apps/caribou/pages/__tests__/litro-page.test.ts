/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest'
import { LitroPage } from '@beatzball/litro/runtime'

// Every route page must be a LitroPage. The router's first swap waits while
// a pointer is down only for those (`components/_first-swap.ts`, #270); a
// page built on plain LitElement swaps under the reader's press and loses
// the tap.
const pages = import.meta.glob<{ default?: unknown }>(['../**/*.ts', '!../**/__tests__/**', '!../components/**'])

describe('route pages', () => {
  it('finds the pages', () => {
    expect(Object.keys(pages).length).toBeGreaterThan(15)
  })

  for (const [path, load] of Object.entries(pages)) {
    it(`${path.slice(3)} exports a LitroPage`, async () => {
      const page = (await load()).default
      expect(typeof page).toBe('function')
      expect((page as { prototype: unknown }).prototype).toBeInstanceOf(LitroPage)
    })
  }
})
