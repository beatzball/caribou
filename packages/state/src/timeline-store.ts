import { batch, computed, effect, signal, type ReadonlySignal } from '@preact/signals-core'
import {
  mastodonTimelineOrder,
  type CaribouClient, type CaribouError, type TimelineKind, type TimelineOrder, type TimelinePage,
  type Status,
} from '@beatzball/caribou-mastodon-client'
import { cacheStatus, mergeStatus, readAs, readerNow, statusCache, type CopySource } from './caches.js'
import { ownerGeneration } from './keep-alive.js'

export interface TimelineStore {
  statusIds:     ReadonlySignal<string[]>
  statuses:      ReadonlySignal<Status[]>
  loading:       ReadonlySignal<boolean>
  error:         ReadonlySignal<CaribouError | null>
  /**
   * Which fetch set `error`, so the view can show it where it belongs. It is
   * set and cleared together with `error`: null whenever `error` is null.
   */
  failedOp:      ReadonlySignal<TimelineOp | null>
  hasMore:       ReadonlySignal<boolean>
  /**
   * Where the next older page starts, as the last page named it: opaque,
   * passed back to the client as it came. Null before the first page and
   * after the last.
   */
  nextCursor:    ReadonlySignal<string | null>
  /** True while `refresh()` is fetching in the background. */
  refreshing:    ReadonlySignal<boolean>
  /** When the list was last fetched or seeded (epoch ms), or 0 before. */
  syncedAt:      ReadonlySignal<number>
  newPosts:      ReadonlySignal<Status[]>
  newPostsCount: ReadonlySignal<number>
  /**
   * True when nothing joins `newPosts` to the list: posts between the two
   * were not read. `applyNewPosts()` then replaces the list instead of
   * adding on top. In feed order (`timelineOrder()` is null) the last check
   * did not reach the top post the list shows. In a sorted timeline more
   * posts came in than a check pages through, or page data (`offer`) did not
   * reach the newest known post.
   */
  gap:           ReadonlySignal<boolean>

  load(): Promise<void>
  loadMore(): Promise<void>
  poll(): Promise<void>
  applyNewPosts(): void
  /**
   * Checks for newer posts behind a list the reader may already be looking
   * at: they go to the new-posts buffer, never into the list. An empty store
   * loads instead.
   */
  refresh(): Promise<void>
  /**
   * Takes a fresh first page from the network by another route (the page's
   * server data). Posts above the newest one the store knows go to the
   * new-posts buffer; known posts only update the status cache. Never pass
   * a cached snapshot: it would count as a sync. Into an empty list the
   * page goes as the list itself, and `nextCursor` says where the next page
   * starts (null: there is none).
   */
  offer(page: Status[], nextCursor: string | null): void
  /** Posts `readAhead` has read and the list does not show yet, in order. */
  ahead:         ReadonlySignal<Status[]>
  /**
   * Reads older pages before the reader gets to them, until `enough()` says
   * so, the list and `ahead` hold `max` posts, it has asked for
   * `TIMELINE_AHEAD_MAX_PAGES` pages, or the timeline ends. The
   * posts wait in `ahead`; `loadMore` takes them from there first, so none
   * is asked for twice. A failure only stops it: `loadMore` asks again.
   * Answers false when it stopped for another reason than the ones above.
   */
  readAhead(enough: () => boolean, max: number): Promise<boolean>
  /** Runs the last fetch that failed again, if any. */
  retry(): Promise<void>

  /** Test-only — do not use in production code. Injects statuses directly
   *  into the new-posts buffer so integration tests can drive applyNewPosts
   *  without a real Mastodon client. */
  _testOnlyPrepend(xs: Status[]): void
}

/** How many posts a check of a sorted timeline asks for at a time (Mastodon's maximum). */
export const TIMELINE_POLL_PAGE = 40

/** The most pages one check pages forward before it goes to the newest page. */
export const TIMELINE_POLL_MAX_PAGES = 3

/**
 * A first page this long may be a full one that the server made shorter (it
 * hides posts after the limit), so the check reads the page under it too.
 */
export const TIMELINE_POLL_LONG_PAGE = TIMELINE_POLL_PAGE / 2

/**
 * How many checks in a row may bring nothing before one also reads the
 * newest page: a page of posts that the server hid after it applied the
 * limit is empty too, and would stop the checks there.
 */
export const TIMELINE_POLL_EMPTY_LIMIT = 10

/** How many posts `loadMore` takes at a time from the ones read ahead. */
export const TIMELINE_AHEAD_STEP = 20

/** The most pages one `readAhead` asks for: a page can be empty and name a next one. */
export const TIMELINE_AHEAD_MAX_PAGES = 10

export type TimelineOp = 'load' | 'loadMore' | 'poll'

export interface CreateTimelineStoreOpts {
  clientSource: () => CaribouClient | null
  pollIntervalMs?: number
  initial?: { statuses: Status[]; nextCursor: string | null }
  /**
   * True for a feed page from a server that is not the reader's. Its posts
   * stay in this store and out of the shared cache, as for a thread, and it
   * asks for no more: the reader's client is on another server. Fresh page
   * data still comes in through `offer`.
   */
  elsewhere?: boolean
}

export function createTimelineStore(kind: TimelineKind, opts: CreateTimelineStoreOpts): TimelineStore {
  const statusIds  = signal<string[]>([])
  const loading    = signal(false)
  const error      = signal<CaribouError | null>(null)
  const failedOp   = signal<TimelineOp | null>(null)
  const hasMore    = signal(true)
  const newPostIds = signal<string[]>([])
  const refreshing = signal(false)
  const syncedAt   = signal(0)
  // The cursor the last page named. It lives here and not in the client,
  // because `activeClient` is a new client whenever `users` changes. It is
  // never derived from a status id: on another network it is not one.
  const cursor     = signal<string | null>(null)
  const gap        = signal(false)
  // Where the page after the gap answer starts, for when it becomes the list.
  let gapCursor: string | null = null
  // The posts read ahead. `cursor` already names the page after them.
  const aheadIds   = signal<string[]>([])
  let readingAhead: Promise<boolean> | null = null
  let aheadPage: Promise<boolean> | null = null
  const reading = () => readingAhead !== null
  // The posts of an `elsewhere` store, by id.
  const own = opts.elsewhere ? signal<ReadonlyMap<string, Status>>(new Map()) : null
  const posts = own ?? statusCache
  const clientSource = own ? () => null : opts.clientSource

  const statuses = computed<Status[]>(() => {
    const cache = posts.value
    return statusIds.value
      .map((id) => cache.get(id))
      .filter((s): s is Status => !!s)
  })
  const newPosts = computed<Status[]>(() => {
    const cache = posts.value
    return newPostIds.value
      .map((id) => cache.get(id))
      .filter((s): s is Status => !!s)
  })
  const ahead = computed<Status[]>(() => {
    const cache = posts.value
    return aheadIds.value.map((id) => cache.get(id)).filter((s): s is Status => !!s)
  })
  const newPostsCount = computed(() => newPostIds.value.length)

  function ingest(page: Status[], source: CopySource): string[] {
    batch(() => { for (const s of page) cacheStatus(s, source) })
    return page.map((s) => s.id)
  }

  // Page data: no reader's token fetched it. A merge, so a copy cached
  // earlier with the token keeps its reader state (filters, flags).
  function ingestPageData(page: Status[]): string[] {
    if (own) own.value = new Map([...own.peek(), ...page.map((s) => [s.id, s] as const)])
    else for (const s of page) mergeStatus(s)
    return page.map((s) => s.id)
  }

  // Track whether the SSR-seeded first page has been "consumed": the first
  // load() after construction is a no-op when seeded (the SSR pageData
  // already paid for that fetch). Subsequent load()s run normally. The
  // first loadMore() starts from `opts.initial.nextCursor`: the SSR fetcher
  // knows where the next page starts.
  let firstLoadConsumed = false

  if (opts.initial) {
    statusIds.value = ingestPageData(opts.initial.statuses)
    hasMore.value = opts.initial.nextCursor != null
    firstLoadConsumed = true
    cursor.value = opts.initial.nextCursor
    syncedAt.value = Date.now()
  }

  // Counts each time the list starts again from a new top: a load, a page
  // into an empty list, a gap applied. A fetch that started before then
  // asked about a list that is gone, and is dropped.
  let listEpoch = 0
  // The check in flight, if any. A check while one is in flight joins it,
  // so the last check to finish is always the last one started.
  let inFlightPoll: Promise<void> | null = null
  // Checks in a row that brought nothing (`TIMELINE_POLL_EMPTY_LIMIT`).
  let emptyChecks = 0

  // The client says how this timeline is ordered: Mastodon sorts by post
  // id, newest first, except bookmarks; a feed whose ids say nothing of age
  // keeps the order it was sent in. With no client the page came from a
  // Mastodon server's public API.
  function order(): TimelineOrder {
    const client = clientSource()
    return client ? client.timelineOrder(kind) : mastodonTimelineOrder(kind)
  }

  async function runFetch(
    params: { sinceId?: string; minId?: string; cursor?: string; limit?: number } | undefined,
    client = clientSource(),
  ): Promise<[TimelinePage, CopySource]> {
    if (!client) return [Object.assign([], { nextCursor: null }), readerNow()]
    return readAs(client, () => client.fetchTimeline(kind, params))
  }

  // A page that names no cursor is the last one, so the store does not ask
  // once more only to learn the list has ended. Only that ends the list: an
  // empty page with a cursor is not the end (README, "SSR seeding").
  function setPaging(page: TimelinePage) {
    cursor.value = page.nextCursor ?? null
    hasMore.value = cursor.value !== null || aheadIds.value.length > 0
  }

  // The operation `retry()` runs again: the last one that failed.
  const ops: Record<TimelineOp, () => Promise<void>> = {
    load: () => load(), loadMore: () => loadMore(), poll: () => poll(),
  }
  function fail(err: unknown, op: TimelineOp) {
    batch(() => {
      error.value = err as CaribouError
      failedOp.value = op
    })
  }
  function succeed() {
    batch(() => {
      error.value = null
      failedOp.value = null
    })
  }

  // A failed older page waits for the reader. The reader is at the bottom,
  // looking at its Retry, so a background check neither takes that place
  // when it fails nor clears it when it works. A check that works says
  // nothing about the older page, and clearing the error would start
  // infinite scroll again on its own: an automatic retry the reader did not
  // ask for. The error stays until the reader presses Retry (or a reload
  // starts the list again). While that Retry runs the error is cleared, but
  // the older page is still pending, so a check in that window keeps out
  // of the way too.
  let retryingOlder = false
  const olderPagePending = () => failedOp.value === 'loadMore' || retryingOlder

  // A sorted timeline. Posts go to the buffer only when the list does not
  // show them yet; a post can come back from the page data and from a check
  // at once. A page can also bring posts older than one a check already
  // found, so the buffer is kept in the client's order. Under a gap answer
  // nothing is added: paging on from `gapCursor` brings those posts.
  function buffer(ids: string[], compare: NonNullable<TimelineOrder>) {
    const shown = new Set(statusIds.value)
    const floor = gap.value ? newPostIds.value.at(-1) : undefined
    const next = Array.from(new Set([...ids, ...newPostIds.value]))
      .filter((id) => !shown.has(id) && (floor === undefined || compare(id, floor) <= 0))
    newPostIds.value = next.sort(compare)
  }

  // A sorted timeline's newest page, when it does not reach down to the
  // newest post read so far: it becomes the gap answer.
  function startGap(ids: string[], nextCursor: string | null, compare: NonNullable<TimelineOrder>) {
    newPostIds.value = Array.from(new Set(ids)).sort(compare)
    gapCursor = nextCursor
    gap.value = true
  }

  // True when a newest page reaches down to `known`, or is all there is.
  const reaches = (page: Status[], nextCursor: string | null, known: string, compare: NonNullable<TimelineOrder>) =>
    nextCursor === null || page.some((s) => compare(s.id, known) >= 0)

  // A timeline in feed order. Ids say nothing of age, so two pages cannot
  // be put in order by their posts, nor by when they arrived. So there is
  // one source and one answer: each check asks from the top post the list
  // shows, its answer is every new entry, and the newest answer replaces the
  // last (spec 6.3, seam 7). An answer that reaches the top shown post puts
  // the entries above it in the buffer. One that does not is a gap: nothing
  // joins it to the list, so applying it replaces the list.
  function answer(page: TimelinePage, ids: string[]) {
    const top = statusIds.value[0]
    const unique = Array.from(new Set(ids))
    const at = top === undefined ? -1 : unique.indexOf(top)
    if (at !== -1 || unique.length === 0) {
      newPostIds.value = at === -1 ? [] : unique.slice(0, at)
      clearGap()
      return
    }
    newPostIds.value = unique
    gapCursor = page.nextCursor ?? null
    gap.value = true
  }

  function clearGap() {
    gapCursor = null
    gap.value = false
  }

  // Each fetch reads the owner generation before its request and checks it
  // again right before it writes anything: a page for an account that is no
  // longer active must not reach the caches or a kept store.

  async function load() {
    if (firstLoadConsumed) {
      firstLoadConsumed = false
      return
    }
    if (own) return
    const generation = ownerGeneration()
    listEpoch += 1
    loading.value = true
    succeed()
    try {
      const [page, source] = await runFetch(undefined)
      if (generation !== ownerGeneration()) return
      batch(() => {
        aheadIds.value = []
        statusIds.value = ingest(page, source)
        setPaging(page)
        syncedAt.value = Date.now()
        succeed()
        // A gap answer belonged to the old list's top.
        if (gap.value) {
          newPostIds.value = []
          clearGap()
        }
      })
    } catch (err) {
      if (generation === ownerGeneration()) fail(err, 'load')
    } finally {
      loading.value = false
    }
  }

  function takeAhead(): boolean {
    const ids = aheadIds.value
    if (ids.length === 0) return false
    batch(() => {
      statusIds.value = [...statusIds.value, ...ids.slice(0, TIMELINE_AHEAD_STEP)]
      aheadIds.value = ids.slice(TIMELINE_AHEAD_STEP)
      hasMore.value = cursor.value !== null || aheadIds.value.length > 0
      if (failedOp.value === 'loadMore') succeed()
    })
    return true
  }

  // One page, landed. False when it failed, or belongs to another account.
  async function readAheadPage(limit: number): Promise<boolean> {
    const generation = ownerGeneration()
    const epoch = listEpoch
    try {
      const [page, source] = await runFetch({ cursor: cursor.value!, limit })
      if (generation !== ownerGeneration()) return false
      // The list started again meanwhile: go on from its own cursor.
      if (epoch !== listEpoch) return true
      batch(() => {
        aheadIds.value = [...aheadIds.value, ...ingest(page, source)]
        setPaging(page)
      })
      return true
    } catch {
      return false
    }
  }

  /** Resolves when nothing is loading. */
  const loaded = () => new Promise<void>((resolve) => {
    let stop: (() => void) | undefined
    stop = effect(() => {
      if (loading.value) return
      resolve()
      queueMicrotask(() => stop?.())
    })
  })

  function readAhead(enough: () => boolean, max: number): Promise<boolean> {
    readingAhead ??= (async () => {
      // The caller can be an effect that the first page set off: `load` ends
      // right after it.
      await Promise.resolve()
      const asked = new Set<string>()
      while (!own && cursor.value && !enough() && asked.size < TIMELINE_AHEAD_MAX_PAGES) {
        // A page that is on its way already moves the cursor.
        if (loading.value) {
          await loaded()
          continue
        }
        const room = max - statusIds.value.length - aheadIds.value.length
        // A cursor that comes back would go round for ever.
        if (room <= 0 || asked.has(cursor.value)) return true
        asked.add(cursor.value)
        aheadPage = readAheadPage(Math.min(TIMELINE_POLL_PAGE, room))
        if (!await aheadPage) return false
      }
      return !own
    })().finally(() => { readingAhead = null })
    return readingAhead
  }

  async function loadMore() {
    if (own || loading.value || !hasMore.value || takeAhead()) return
    // The page that is on its way is the one to ask for.
    if (reading()) {
      const epoch = listEpoch
      while (reading() && aheadIds.value.length === 0 && epoch === listEpoch) await aheadPage
      if (epoch !== listEpoch || loading.value || !hasMore.value || takeAhead()) return
    }
    const anchor = cursor.value
    if (!anchor) return
    const generation = ownerGeneration()
    const epoch = listEpoch
    loading.value = true
    try {
      const [page, source] = await runFetch({ cursor: anchor })
      // The list started again from a new top while this page was out: it
      // belongs to the old list.
      if (generation !== ownerGeneration() || epoch !== listEpoch) return
      batch(() => {
        statusIds.value = [...statusIds.value, ...ingest(page, source)]
        setPaging(page)
        succeed()
      })
    } catch (err) {
      if (generation !== ownerGeneration() || epoch !== listEpoch) return
      // The cursor is unchanged: the next try asks from the same place.
      fail(err, 'loadMore')
    } finally {
      loading.value = false
    }
  }

  function poll(): Promise<void> {
    if (inFlightPoll) return inFlightPoll
    const run = checkOnce().finally(() => { if (inFlightPoll === run) inFlightPoll = null })
    inFlightPoll = run
    return run
  }

  async function checkOnce() {
    if (own) return
    const compare = order()
    // A sorted buffer holds posts newer than the list, so ask from its top.
    // A feed asks from the top shown post: its answer is every new entry.
    const first = compare ? newPostIds.value[0] ?? statusIds.value[0] : statusIds.value[0]
    if (!first) return
    const generation = ownerGeneration()
    const epoch = listEpoch
    const client = clientSource()
    // A check that lands for another account, or for a list that started
    // again since it went out, is dropped; the next check asks again.
    const stale = () => generation !== ownerGeneration() || epoch !== listEpoch
      || clientSource()?.userKey !== client?.userKey
    // A failed check earlier left an error; this one worked.
    const worked = () => {
      syncedAt.value = Date.now()
      if (!olderPagePending()) succeed()
    }
    try {
      if (!compare) {
        const [page, source] = await runFetch({ sinceId: first }, client)
        if (stale()) return
        batch(() => {
          worked()
          answer(page, ingest(page, source))
        })
        return
      }
      // Page forward from the newest known post. `since_id` would give the
      // newest page and leave a hole under it when more than a page came in.
      const read: Array<[TimelinePage, CopySource]> = []
      const newerThan = (page: Status[], id: string) => page.some((s) => compare(s.id, id) < 0)
      const gapAt = ([page, source]: [TimelinePage, CopySource]) => batch(() => {
        worked()
        startGap(ingest(page, source), page.nextCursor ?? null, compare)
      })
      let top = first
      let full = true
      for (let i = 0; full && i < TIMELINE_POLL_MAX_PAGES; i++) {
        const [page, source] = await runFetch({ minId: top, limit: TIMELINE_POLL_PAGE }, client)
        if (stale()) return
        read.push([page, source])
        // A post at or below the asked one: the server ignored `min_id` and
        // sent its newest page, which joins what is known.
        const joined = page.some((s) => compare(s.id, top) >= 0)
        for (const s of page) if (compare(s.id, top) < 0) top = s.id
        // After a short page the next check goes on from its top.
        full = page.length >= TIMELINE_POLL_PAGE && !joined
        // A server can also send its newest page and leave posts out under
        // it (`min_id` ignored, or read as `since_id`). The page after the
        // first one tells: it must hold nothing newer than the asked post.
        if (i === 0 && !joined && page.length >= TIMELINE_POLL_LONG_PAGE && page.nextCursor) {
          const [below] = await runFetch({ cursor: page.nextCursor, limit: TIMELINE_POLL_PAGE }, client)
          if (stale()) return
          if (newerThan(below, first)) return gapAt([page, source])
        }
      }
      emptyChecks = top === first ? emptyChecks + 1 : 0
      if (full || emptyChecks >= TIMELINE_POLL_EMPTY_LIMIT) {
        // Too many to page through, or maybe stuck: read the newest page.
        const [newest, source] = await runFetch({ limit: TIMELINE_POLL_PAGE }, client)
        if (stale()) return
        // Only now: after a failed read the next check tries it again.
        emptyChecks = 0
        if (newerThan(newest, top) && !reaches(newest, newest.nextCursor ?? null, top, compare)) {
          return gapAt([newest, source])
        }
        read.push([newest, source])
      }
      batch(() => {
        worked()
        const ids = read.flatMap(([page, source]) => ingest(page, source))
        // The newest page can reach below the first post asked from.
        const fresh = ids.filter((id) => compare(id, first) < 0)
        if (fresh.length > 0) buffer(fresh, compare)
      })
    } catch (err) {
      if (!stale() && !olderPagePending()) fail(err, 'poll')
    }
  }

  async function refresh() {
    if (loading.value || refreshing.value) return
    if (statusIds.value.length === 0) {
      // A store the server seeded with an empty page skips its first load;
      // a refresh is asked for on purpose, so it fetches.
      firstLoadConsumed = false
      return load()
    }
    refreshing.value = true
    try {
      await poll()
    } finally {
      refreshing.value = false
    }
  }

  async function retry() {
    const op = failedOp.value
    if (!op) return
    succeed()
    if (op !== 'loadMore') return ops[op]()
    retryingOlder = true
    try {
      await ops[op]()
    } finally {
      retryingOlder = false
    }
  }

  function offer(page: Status[], nextCursor: string | null) {
    batch(() => {
      // Page data comes from the public API, which knows nothing of the
      // reader: its copy of a post the reader favourited says it is not.
      // `mergeStatus` takes edits and counts from it and keeps the flags.
      const ids = ingestPageData(page)
      syncedAt.value = Date.now()
      if (statusIds.value.length === 0) {
        listEpoch += 1
        clearGap()
        aheadIds.value = []
        statusIds.value = ids
        // The page names where the next one starts.
        hasMore.value = nextCursor != null
        cursor.value = nextCursor
        firstLoadConsumed = false
        return
      }
      // A feed takes new entries from its checks only. Page data is fetched
      // on its own, so nothing says whether it is newer or older than the
      // last check's answer; the next check sees the same entries anyway.
      const compare = order()
      if (!compare) return
      // A page that ends above the newest known post leaves posts between
      // the two that nobody has read.
      const known = newPostIds.value[0] ?? statusIds.value[0]!
      if (page.length > 0 && !reaches(page, nextCursor, known, compare)) {
        startGap(ids, nextCursor, compare)
        return
      }
      // The page is newest first, so everything above the first post the
      // list already shows is new to the reader, including posts below one
      // a check has already put in the buffer.
      const shown = new Set(statusIds.value)
      const cut = ids.findIndex((id) => shown.has(id))
      const fresh = cut === -1 ? ids : ids.slice(0, cut)
      if (fresh.length > 0) buffer(fresh, compare)
    })
  }

  function applyNewPosts() {
    if (gap.value) {
      // Nothing joins the answer to the list, so it becomes the list.
      batch(() => {
        listEpoch += 1
        aheadIds.value = []
        statusIds.value = newPostIds.value
        newPostIds.value = []
        cursor.value = gapCursor
        hasMore.value = gapCursor !== null
        clearGap()
      })
      return
    }
    if (newPostIds.value.length === 0) return
    statusIds.value = Array.from(new Set([...newPostIds.value, ...statusIds.value]))
    newPostIds.value = []
  }

  // test-only — do not use in production code
  function _testOnlyPrepend(xs: Status[]): void {
    const ids = ingest(xs, readerNow())
    const compare = order()
    if (compare) buffer(ids, compare)
    else newPostIds.value = Array.from(new Set([...ids, ...newPostIds.value]))
  }

  return {
    statusIds, statuses, loading, error, failedOp, hasMore, nextCursor: cursor, refreshing, syncedAt,
    newPosts, newPostsCount, gap, ahead, readAhead,
    load, loadMore, poll, applyNewPosts, refresh, retry, offer, _testOnlyPrepend,
  }
}
