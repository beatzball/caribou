import { batch, signal, type ReadonlySignal, type Signal } from '@preact/signals-core'
import { CaribouError, type CaribouClient, type Status } from '@beatzball/caribou-mastodon-client'
import { cacheStatus, mergeStatus, readSource, type CopySource } from './caches.js'
import { ownerGeneration } from './keep-alive.js'
import type { UserKey } from '@beatzball/caribou-auth'

export type AsyncState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'error'; error: CaribouError }

export interface ThreadContext {
  ancestors: Status[]
  descendants: Status[]
}

export interface ThreadStore {
  focused: ReadonlySignal<AsyncState<Status>>
  context: ReadonlySignal<AsyncState<ThreadContext>>
  /**
   * Asks for the post and its context, each published as soon as it is
   * ready. After a failure, a second call asks only for what is not ready.
   */
  load(): Promise<void>
  /**
   * Takes a fresh copy of the thread fetched by another route (the page's
   * server data). Posts already shown get their fresh copy in place; new
   * replies go after the last one, so nothing above the reader moves.
   */
  offer(fresh: ThreadPageCopy): void
  /**
   * Reads the context with the reader's token, for a thread that came from
   * page data: the server reads with no token, so it misses the replies only
   * the reader may see. The first answer replaces the context; a later one
   * adds its new replies at the end, like `offer`. A failure changes
   * nothing. Asks at most once in `READER_READ_MS`. Call it only when the
   * client's server is the one the page data came from.
   */
  readAsReader(): Promise<void>
  /**
   * `readAsReader`, and the post too: for a kept thread that has no page data,
   * so nothing else would say that the post was edited, deleted or closed to
   * the reader. A post that is gone ends as `not_found`; any other failure
   * keeps it. The post is asked for at most once in `READER_READ_MS`.
   */
  readAgain(): Promise<void>
  /**
   * Shows a reply the reader just sent, when it answers the post or a reply
   * in this thread. It goes after the last reply, like any reply that comes
   * later, so nothing on screen moves. It stays when an older answer of the
   * server, without it, comes after it. `by` is the account that sent it: a
   * reply from any other account than this store's is left out.
   */
  addOwn(reply: Status, by: UserKey): void
  /**
   * True once the active account changed after this store was made. Its
   * client is the earlier account's, so it asks nothing more and drops every
   * answer that is still on its way.
   */
  isStale(): boolean

  /** Test-only — do not use in production code. Injects descendants directly
   *  into the context signal so integration tests can drive descendant-arrival
   *  scenarios without a real Mastodon client. Mirrors _testOnlyPrepend on
   *  TimelineStore. */
  _testOnlySetDescendants(xs: Status[]): void
}

/** A thread as page data carries it. */
export interface ThreadPageCopy extends ThreadContext {
  focused: Status
  /** The server could not read the context: both lists are empty. */
  contextFailed?: boolean
  /** Set when a client with a token read this copy, not the server: that read. */
  source?: CopySource
}

/** A full page load mounts a thread twice; the second one does not ask again. */
export const READER_READ_MS = 10_000

export interface CreateThreadStoreOpts {
  initial?: ThreadPageCopy
  /** False for a post that is not the one asked for: the read then ends as `not_found`. */
  accept?: (post: Status) => boolean
  /**
   * True for a thread from a server that is not the reader's. Its posts stay
   * in this store: the shared cache is keyed by id, and there the same id is
   * another post.
   */
  elsewhere?: boolean
}

export function createThreadStore(
  client: CaribouClient,
  statusId: string,
  opts: CreateThreadStoreOpts,
): ThreadStore {
  const focused = signal<AsyncState<Status>>({ status: 'idle' })
  const context = signal<AsyncState<ThreadContext>>({ status: 'idle' })

  const merged = (s: Status, source?: CopySource) => opts.elsewhere ? s : mergeStatus(s, source)
  const cached = (s: Status, source: CopySource) => { if (!opts.elsewhere) cacheStatus(s, source) }

  if (opts.initial) {
    // A merge, not a plain write: the server's copy has no reader state,
    // and a copy cached earlier with the reader's token keeps its own.
    const { focused: post, ancestors, descendants, source } = opts.initial
    for (const s of [post, ...ancestors, ...descendants]) merged(s, source)
    focused.value = { status: 'ready', data: opts.initial.focused }
    context.value = opts.initial.contextFailed
      ? { status: 'error', error: new CaribouError('unknown', 'the server could not read the context') }
      : {
          status: 'ready',
          data: {
            ancestors: opts.initial.ancestors,
            descendants: opts.initial.descendants,
          },
        }
  }

  const madeFor = ownerGeneration()
  const isStale = () => madeFor !== ownerGeneration()

  // Numbers the reads of one half: two can be open at once (a slow one, then
  // a revisit), and only the last one asked for counts. An older answer goes
  // neither to the view nor to the shared cache.
  function readCounter() {
    let last = 0
    return () => {
      const mine = ++last
      return () => mine === last
    }
  }
  const beginPost = readCounter()
  const beginContext = readCounter()

  // One half of the thread: published as soon as it is here. A half that is
  // ready is not asked for again, and one on its way is shared, so a retry
  // of the half that failed does not wait for the other.
  function partLoader<T>(part: Signal<AsyncState<T>>, begin: () => () => boolean, fetch: () => Promise<T>, cache: (data: T, source: CopySource) => void) {
    let running: Promise<void> | null = null
    // An error, not "loading": the view may stay, and nothing else will come.
    function settleStale() {
      if (part.peek().status !== 'ready') {
        part.value = { status: 'error', error: new CaribouError('unknown', 'the account changed') }
      }
    }
    async function run() {
      if (isStale()) return settleStale()
      part.value = { status: 'loading' }
      const source = readSource(client.userKey)
      const isLast = begin()
      try {
        const data = await fetch()
        if (isStale()) return settleStale()
        if (!isLast()) return
        batch(() => {
          cache(data, source)
          part.value = { status: 'ready', data }
        })
      } catch (err) {
        if (isStale()) return settleStale()
        if (!isLast()) return
        // `offer` may have filled this half meanwhile; a late failure keeps it.
        if (part.peek().status !== 'ready') part.value = { status: 'error', error: err as CaribouError }
      }
    }
    return () => {
      const { status } = part.peek()
      if (status === 'ready') return Promise.resolve()
      // Open, but no longer the last one: a newer read has ended this half.
      if (running && status === 'loading') return running
      const mine: Promise<void> = run().finally(() => { if (running === mine) running = null })
      return running = mine
    }
  }

  let postAskedAt = -Infinity
  async function fetchPost(): Promise<Status> {
    postAskedAt = Date.now()
    const post = await client.fetchStatus(statusId)
    if (opts.accept && !opts.accept(post)) throw new CaribouError('not_found', 'another author\'s post')
    return post
  }
  const loadFocused = partLoader(focused, beginPost, fetchPost, cached)
  // Whether the context on screen was read by the client, and when.
  let ownContext = opts.initial?.source !== undefined
  let askedAt = -Infinity
  function cacheContext({ ancestors, descendants }: ThreadContext, source: CopySource) {
    for (const s of [...ancestors, ...descendants]) cached(s, source)
    ownContext = true
  }
  const loadReplies = partLoader(context, beginContext, () => {
    askedAt = Date.now()
    return client.fetchThread(statusId)
  }, cacheContext)

  const loadContext = () => loadReplies().then(showOwn)

  // The replies the reader sent while this store lived.
  const own: Status[] = []
  function showOwn() {
    if (context.peek().status !== 'ready' || own.length === 0 || isStale()) return
    const { data } = context.peek() as { data: ThreadContext }
    const shown = new Set([statusId, ...data.descendants.map((s) => s.id)])
    const missing = own.filter((s) => {
      if (shown.has(s.id) || !shown.has(s.inReplyToId!)) return false
      shown.add(s.id)
      return true
    })
    if (missing.length > 0) {
      context.value = { status: 'ready', data: { ...data, descendants: [...data.descendants, ...missing] } }
    }
  }

  function addOwn(reply: Status, by: UserKey) {
    // Another server's ids are not the ids the reader's reply names.
    if (!reply.inReplyToId || opts.elsewhere || client?.userKey !== by) return
    own.push(reply)
    showOwn()
  }

  async function load(): Promise<void> {
    await Promise.all([loadFocused(), loadContext()])
  }

  async function readAsReader(): Promise<void> {
    if (context.peek().status !== 'ready') return loadContext()
    if (isStale() || Date.now() - askedAt < READER_READ_MS) return
    askedAt = Date.now()
    const source = readSource(client.userKey)
    const isLast = beginContext()
    let fresh: ThreadContext
    try {
      fresh = await client.fetchThread(statusId)
    } catch {
      if (isLast()) askedAt = -Infinity
      return
    }
    // The account changed meanwhile: these posts are not for this reader.
    if (isStale() || !isLast()) return
    batch(() => {
      // Once the reader's own reply is in the list, nothing in it moves or
      // goes: the answer joins as a later one.
      const { descendants } = (context.peek() as { data: ThreadContext }).data
      const first = !ownContext && !descendants.some((s) => own.some((o) => o.id === s.id))
      cacheContext(fresh, source)
      if (first) context.value = { status: 'ready', data: fresh }
      else addReplies(fresh, new Map([...fresh.ancestors, ...fresh.descendants].map((s) => [s.id, s])))
      showOwn()
    })
  }

  async function readPostAgain(): Promise<void> {
    if (focused.peek().status !== 'ready') return loadFocused()
    if (isStale() || Date.now() - postAskedAt < READER_READ_MS) return
    const source = readSource(client.userKey)
    const isLast = beginPost()
    try {
      const post = await fetchPost()
      if (isStale() || !isLast()) return
      batch(() => {
        cached(post, source)
        focused.value = { status: 'ready', data: post }
      })
    } catch (err) {
      if (isStale() || !isLast()) return
      if ((err as CaribouError).code === 'not_found') focused.value = { status: 'error', error: err as CaribouError }
      else postAskedAt = -Infinity
    }
  }

  async function readAgain(): Promise<void> {
    await Promise.all([readPostAgain(), readAsReader()])
  }

  function offer(fresh: ThreadPageCopy) {
    batch(() => offerNow(fresh))
  }

  // A reply that the fresh thread no longer has stays, and a new ancestor is
  // not added: both would move the posts above the reader.
  function offerNow(fresh: ThreadPageCopy) {
    const byId = new Map<string, Status>()
    for (const s of [fresh.focused, ...fresh.ancestors, ...fresh.descendants]) byId.set(s.id, merged(s, fresh.source))
    focused.value = { status: 'ready', data: byId.get(fresh.focused.id)! }
    if (!fresh.contextFailed) addReplies(fresh, byId)
    showOwn()
  }

  function addReplies(fresh: ThreadContext, byId: ReadonlyMap<string, Status>) {
    const latest = (s: Status) => byId.get(s.id) ?? s
    if (context.value.status !== 'ready') {
      context.value = { status: 'ready', data: {
        ancestors: fresh.ancestors.map(latest), descendants: fresh.descendants.map(latest),
      } }
      return
    }
    const { ancestors, descendants } = context.value.data
    const shown = new Set(descendants.map((s) => s.id))
    context.value = { status: 'ready', data: {
      ancestors: ancestors.map(latest),
      descendants: [
        ...descendants.map(latest),
        ...fresh.descendants.filter((s) => !shown.has(s.id)).map(latest),
      ],
    } }
  }

  // test-only — do not use in production code
  function _testOnlySetDescendants(xs: Status[]): void {
    for (const s of xs) cacheStatus(s)
    const currentAncestors =
      context.value.status === 'ready' ? context.value.data.ancestors : []
    context.value = { status: 'ready', data: { ancestors: currentAncestors, descendants: xs } }
  }

  return { focused, context, load, offer, readAsReader, readAgain, addOwn, isStale, _testOnlySetDescendants }
}
