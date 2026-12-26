// Apart from `visit-count.ts`: the privacy page reads this, and its module is
// in the browser's build too.

export interface VisitTarget { url: string; website: string }

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/** Where the counts go, or null when `UMAMI_URL` or `UMAMI_WEBSITE_ID` is absent or not usable. */
export function visitTarget(env: Record<string, string | undefined> = process.env): VisitTarget | null {
  const website = env.UMAMI_WEBSITE_ID?.trim() ?? ''
  if (!UUID.test(website)) return null
  try {
    const url = new URL(env.UMAMI_URL?.trim() ?? '')
    const local = ['localhost', '127.0.0.1'].includes(url.hostname)
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return null
    return { url: `${url.origin}/api/send`, website }
  } catch {
    return null
  }
}

/** For the page's head: tells the browser that this site counts. */
export const visitsHead = (): string => visitTarget() ? '<meta name="caribou-visits" content="on">' : ''
