// Counts page views, when the operator turned that on (README, "Counting
// visits"). The browser sends only the kind of page and the kind of place
// the reader came from. The choice is per device: one localStorage key.
import { signal } from '@preact/signals-core'
import { ROUTE_ALIAS_EVENT } from './_bluesky-route.js'
import { pageKind, sourceOf } from './_visit-kinds.js'

export const VISITS_KEY = 'caribou.visits'
/** The server prints this meta tag only when it counts. */
export const VISITS_META = 'caribou-visits'

/** `ok`: the reader closed the note. `off`: not counted. Null: no choice yet. */
export type VisitChoice = 'ok' | 'off' | null

/** The choice shown now. `startVisitCount` and `setVisitChoice` keep it current. */
export const visitChoice = signal<VisitChoice>(null)

/** The page the router shows now. The note stands above the bottom bar, which `/` does not have. */
export const visitPath = signal('/')

/** Whether this deployment counts visits at all. */
export function countsVisits(doc: Document = document): boolean {
  return doc.querySelector(`meta[name="${VISITS_META}"]`) !== null
}

/** Whether the browser itself asks sites not to follow its reader. */
export function browserSaysNo(nav: Navigator = navigator): boolean {
  return nav.doNotTrack === '1' || (nav as { globalPrivacyControl?: boolean }).globalPrivacyControl === true
}

/** The stored choice. `off` when storage is blocked: a "no" could not be read. */
export function readVisitChoice(win: Window = window): VisitChoice {
  try {
    const raw = win.localStorage.getItem(VISITS_KEY)
    return raw === 'ok' || raw === 'off' ? raw : null
  } catch {
    return 'off'
  }
}

// "Off" that storage refused: it holds in this tab until the reader turns
// the counts on again.
let offHere = false

/** Reads the stored choice again. */
export function syncVisitChoice(win: Window = window): void {
  visitChoice.value = offHere ? 'off' : readVisitChoice(win)
}

/** Saves the choice. Answers false when storage refused it. */
export function setVisitChoice(choice: 'ok' | 'off'): boolean {
  try {
    window.localStorage.setItem(VISITS_KEY, choice)
  } catch {
    if (choice === 'off') {
      offHere = true
      visitChoice.value = 'off'
    }
    return false
  }
  offHere = false
  visitChoice.value = choice
  return true
}

/**
 * Counts the page that is open now and each one the router opens after it.
 * A change of only the query (typing in the search) is no new page.
 */
export function startVisitCount(win: Window, doc: Document, outlet: Element): () => void {
  if (!countsVisits(doc)) return () => {}
  syncVisitChoice(win)
  const path = () => win.location.pathname.replace(/\/+$/, '') || '/'
  visitPath.value = path()
  let last: string | null = null
  let from = sourceOf(doc.referrer, win.location.hostname)

  const count = () => {
    // The router has put the page in place: nothing in the outlet still waits.
    if (!outlet.hasAttribute('data-litro-settled') || path() === last) return
    last = path()
    visitPath.value = last
    const page = pageKind(last)
    const source = from
    from = null
    // `webdriver`: a test or a robot drives this browser.
    if (!page || visitChoice.value === 'off' || browserSaysNo(win.navigator) || win.navigator.webdriver) return
    void win.fetch('/api/visit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(source ? { page, from: source } : { page }),
      keepalive: true,
      // The page's address names a person, a post or a search. It stays here.
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
    }).catch(() => {})
  }
  const pages = new MutationObserver(count)
  pages.observe(outlet, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'data-litro-settled'] })
  // The same page under its other address (`replaceDidRoute`).
  const onAlias = () => { last = path() }
  const onStorage = (e: StorageEvent) => {
    if (e.key === VISITS_KEY || e.key === null) syncVisitChoice(win)
  }
  win.addEventListener(ROUTE_ALIAS_EVENT, onAlias)
  win.addEventListener('storage', onStorage)
  count()
  return () => {
    pages.disconnect()
    win.removeEventListener(ROUTE_ALIAS_EVENT, onAlias)
    win.removeEventListener('storage', onStorage)
  }
}
