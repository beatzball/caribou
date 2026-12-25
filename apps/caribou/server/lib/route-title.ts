import type { H3Event } from 'h3'
import type { Account, Status } from '@beatzball/caribou-mastodon-client'
import { linkPreview, previewHead } from './link-preview.js'
import { profileTitleName, routeTitle, threadTitleName } from '../../components/_route-title.js'

export const escapeTitle = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export function serverRouteTitle(url: URL, data: Record<string, unknown>): string {
  const account = data.account as Account | undefined
  const focused = data.focused as Status | undefined
  const name = data.kind === 'ok'
    ? focused ? threadTitleName(focused) : profileTitleName(account)
    : undefined
  return escapeTitle(routeTitle(url, name))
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
