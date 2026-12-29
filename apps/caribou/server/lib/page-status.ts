import { getRequestHeader, getResponseStatus, setResponseStatus, type H3Event } from 'nitro/h3'

/** The HTTP status that says what `data` shows. */
export function pageStatus(data: unknown): 200 | 404 | 502 {
  const { kind, missing } = (data ?? {}) as { kind?: unknown; missing?: unknown }
  if (kind === 'not-found') return 404
  if (kind === 'error') return missing === true ? 404 : 502
  return 200
}

/**
 * Answers a page that shows an error, or that something is not there, with
 * that status. A crawler, a link checker or a cache reads only the status.
 *
 * A client-side navigation asks for the page data alone, as JSON. That
 * always gets a 200: the router drops the body of a failed answer, and the
 * body says what went wrong.
 */
export function withPageStatus(module: Record<string, unknown>): Record<string, unknown> {
  const pageData = module.pageData as { __litroPageData?: boolean; fetcher: (event: H3Event) => Promise<unknown> } | undefined
  if (!pageData?.__litroPageData) return module
  return {
    ...module,
    pageData: {
      ...pageData,
      fetcher: async (event: H3Event) => {
        const data = await pageData.fetcher(event)
        if (getRequestHeader(event, 'accept')?.includes('application/json')) setResponseStatus(event, 200)
        // A page that set its own status keeps it.
        else if (getResponseStatus(event) === 200) setResponseStatus(event, pageStatus(data))
        return data
      },
    },
  }
}
