import type { H3Event } from 'nitro/h3'
import { linkPreview, previewHead } from './link-preview.js'
import { routeTitle } from '../../components/_route-title.js'

export const escapeTitle = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

// The page's title names an account only when its link preview does.
export function serverRouteTitle(url: URL, data: Record<string, unknown>): string {
  return escapeTitle(routeTitle(url, linkPreview(url, data).name))
}

// Whether the page's data gives the head its title and preview tags.
export const hasPageData = (module: Record<string, unknown>): boolean =>
  (module.pageData as { __litroPageData?: boolean } | undefined)?.__litroPageData === true

// Litro extracts seoTitle and seoHead before serializing the data. Keep that boundary
// shared too, without extra fetches or browser-only imports.
export function withRouteTitle(module: Record<string, unknown>, url: URL, origin: string): Record<string, unknown> {
  const pageData = module.pageData as { __litroPageData?: boolean; fetcher: (event: H3Event) => Promise<Record<string, unknown>> } | undefined
  if (!pageData?.__litroPageData) return module
  return {
    ...module,
    pageData: {
      ...pageData,
      fetcher: async (event: H3Event) => {
        const data = await pageData.fetcher(event)
        return { ...data, seoTitle: serverRouteTitle(url, data), seoHead: previewHead(origin, linkPreview(url, data)) }
      },
    },
  }
}
