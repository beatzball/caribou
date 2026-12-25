import { getRequestHeader, type H3Event } from 'h3'

/** Page file -> its scripts, relative to dist/client. Written by nitro.config.ts at build. */
declare const __CARIBOU_ROUTE_CHUNKS__: Record<string, string[]> | undefined

const ROUTE_CHUNKS = typeof __CARIBOU_ROUTE_CHUNKS__ === 'object' ? __CARIBOU_ROUTE_CHUNKS__ : {}

/** The preload links for the scripts of the page at `filePath` (`…/pages/local.ts`). */
export function modulePreloads(filePath: string, chunks = ROUTE_CHUNKS): string {
  const files = chunks[filePath.slice(filePath.lastIndexOf('/pages/') + 1)] ?? []
  return files.map((file) => `<link rel="modulepreload" href="/_litro/${file}">`).join('')
}

/**
 * Prints the preload links of a page at the end of its HTML, through Litro's
 * `bodyScript`. Without them the browser finds the scripts step by step: the
 * entry, then app-main, then the page.
 *
 * Not in the head: there they compete with the posts, and on `/` with the
 * forward of a signed-in reader, whose timeline then painted about 0.4 s
 * later in one of five loads (measured on a slow phone profile, issue #355).
 */
export function withModulePreloads(
  module: Record<string, unknown>, filePath: string, chunks = ROUTE_CHUNKS,
): Record<string, unknown> {
  const pageData = module.pageData as { __litroPageData?: boolean; fetcher: (event: H3Event) => Promise<Record<string, unknown>> } | undefined
  const links = modulePreloads(filePath, chunks)
  // `litro dev` serves the source; the chunks are of an older build, if any.
  if (process.env.LITRO_DEV === 'true') return module
  if (!pageData?.__litroPageData || !links) return module
  return {
    ...module,
    pageData: {
      ...pageData,
      fetcher: async (event: H3Event) => {
        const data = await pageData.fetcher(event)
        // A client-side navigation asks for the data alone.
        if (getRequestHeader(event, 'accept')?.includes('application/json')) return data
        return { ...data, bodyScript: links + (typeof data.bodyScript === 'string' ? data.bodyScript : '') }
      },
    },
  }
}
