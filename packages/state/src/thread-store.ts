import { batch, signal, type ReadonlySignal, type Signal } from '@preact/signals-core'
import type { CaribouClient, CaribouError, Status } from '@beatzball/caribou-mastodon-client'
import { cacheStatus, mergeStatus, readSource, type CopySource } from './caches.js'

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
  offer(fresh: ThreadContext & { focused: Status }): void

  /** Test-only — do not use in production code. Injects descendants directly
   *  into the context signal so integration tests can drive descendant-arrival
   *  scenarios without a real Mastodon client. Mirrors _testOnlyPrepend on
   *  TimelineStore. */
  _testOnlySetDescendants(xs: Status[]): void
}

export interface CreateThreadStoreOpts {
  initial?: {
    focused: Status
    ancestors: Status[]
    descendants: Status[]
  }
}

export function createThreadStore(
  client: CaribouClient,
  statusId: string,
  opts: CreateThreadStoreOpts,
): ThreadStore {
  const focused = signal<AsyncState<Status>>({ status: 'idle' })
  const context = signal<AsyncState<ThreadContext>>({ status: 'idle' })

  if (opts.initial) {
    // A merge, not a plain write: the server's copy has no reader state,
    // and a copy cached earlier with the reader's token keeps its own.
    mergeStatus(opts.initial.focused)
    for (const s of opts.initial.ancestors) mergeStatus(s)
    for (const s of opts.initial.descendants) mergeStatus(s)
    focused.value = { status: 'ready', data: opts.initial.focused }
    context.value = {
      status: 'ready',
      data: {
        ancestors: opts.initial.ancestors,
        descendants: opts.initial.descendants,
      },
    }
  }

  // One half of the thread: published as soon as it is here. A half that is
  // ready is not asked for again, and one on its way is shared, so a retry
  // of the half that failed does not wait for the other.
  function partLoader<T>(part: Signal<AsyncState<T>>, fetch: () => Promise<T>, cache: (data: T, source: CopySource) => void) {
    let running: Promise<void> | null = null
    async function run() {
      part.value = { status: 'loading' }
      const source = readSource(client.userKey)
      try {
        const data = await fetch()
        batch(() => {
          cache(data, source)
          part.value = { status: 'ready', data }
        })
      } catch (err) {
        // `offer` may have filled this half meanwhile; a late failure keeps it.
        if (part.peek().status !== 'ready') part.value = { status: 'error', error: err as CaribouError }
      }
    }
    return () => part.peek().status === 'ready' ? Promise.resolve() : (running ??= run().finally(() => { running = null }))
  }

  const loadFocused = partLoader(focused, () => client.fetchStatus(statusId), (s, source) => { cacheStatus(s, source) })
  const loadContext = partLoader(context, () => client.fetchThread(statusId), ({ ancestors, descendants }, source) => {
    for (const s of [...ancestors, ...descendants]) cacheStatus(s, source)
  })

  async function load(): Promise<void> {
    await Promise.all([loadFocused(), loadContext()])
  }

  function offer(fresh: ThreadContext & { focused: Status }) {
    batch(() => offerNow(fresh))
  }

  // A reply that the fresh thread no longer has stays, and a new ancestor is
  // not added: both would move the posts above the reader.
  function offerNow(fresh: ThreadContext & { focused: Status }) {
    const byId = new Map<string, Status>()
    for (const s of [fresh.focused, ...fresh.ancestors, ...fresh.descendants]) byId.set(s.id, mergeStatus(s))
    const latest = (s: Status) => byId.get(s.id) ?? s
    focused.value = { status: 'ready', data: byId.get(fresh.focused.id)! }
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

  return { focused, context, load, offer, _testOnlySetDescendants }
}
