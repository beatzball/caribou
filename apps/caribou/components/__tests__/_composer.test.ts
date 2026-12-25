import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ALICE = 'alice@example.social'
const BOB = 'bob@example.social'

const loadError = () => new TypeError('Failed to fetch dynamically imported module')

async function setup() {
  vi.resetModules()
  const { activeUserKey } = await import('@beatzball/caribou-state')
  const composer = await import('../_composer.js')
  activeUserKey.value = null
  const target = Object.assign(new EventTarget(), {
    document: { readyState: 'complete' },
    location: { href: 'https://caribou.example/home' },
    requestIdleCallback: (run: () => void) => { idle.push(run) },
  })
  const idle: (() => void)[] = []
  const settle: { ok: () => void; fail: (err?: unknown) => void }[] = []
  const load = vi.fn(() => new Promise<void>((resolve, reject) => {
    settle.push({ ok: resolve, fail: (err = loadError()) => reject(err as Error) })
  }))
  composer.startComposer(target as unknown as Window, load)
  const composes: unknown[] = []
  const toasts: unknown[] = []
  target.addEventListener('caribou:compose', (e) => composes.push((e as CustomEvent).detail))
  target.addEventListener('caribou:toast', (e) => toasts.push((e as CustomEvent).detail))
  const press = (detail: unknown) => target.dispatchEvent(new CustomEvent('caribou:compose', { detail }))
  const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve() }
  return { activeUserKey, composer, target, idle, settle, load, composes, toasts, press, flush }
}

describe('the compose dialog loads on first use', () => {
  let t: Awaited<ReturnType<typeof setup>>
  beforeEach(async () => { t = await setup() })
  afterEach(() => { t.activeUserKey.value = null })

  it('never loads for a signed-out reader', () => {
    t.press({})
    expect(t.idle).toHaveLength(0)
    expect(t.load).not.toHaveBeenCalled()
  })

  it('loads once, when idle, for a signed-in reader', async () => {
    t.activeUserKey.value = ALICE
    t.activeUserKey.value = BOB
    expect(t.load).not.toHaveBeenCalled()
    expect(t.idle).toHaveLength(1)
    t.idle[0]!()
    t.settle[0]!.ok()
    await t.flush()
    t.press({ a: 1 })
    await t.flush()
    expect(t.load).toHaveBeenCalledTimes(1)
    // The dialog heard the press itself; it is not sent again.
    expect(t.composes).toEqual([{ a: 1 }])
  })

  it('does not load for a reader who signed out before the page was idle, but for the next one', () => {
    t.activeUserKey.value = ALICE
    t.activeUserKey.value = null
    t.idle[0]!()
    expect(t.load).not.toHaveBeenCalled()
    t.activeUserKey.value = BOB
    t.idle[1]!()
    expect(t.load).toHaveBeenCalledTimes(1)
  })

  it('sends the newest early press again, once, with its own detail', async () => {
    t.activeUserKey.value = ALICE
    const newest = { inReplyTo: { id: '2' } }
    t.press({ inReplyTo: { id: '1' } })
    t.press(newest)
    expect(t.load).toHaveBeenCalledTimes(1)
    t.composes.length = 0
    t.settle[0]!.ok()
    await t.flush()
    expect(t.composes).toHaveLength(1)
    expect(t.composes[0]).toBe(newest)
  })

  const goTo = (path: string) => {
    t.target.location.href = `https://caribou.example${path}`
    t.target.dispatchEvent(new Event('popstate'))
  }
  describe.each([
    ['page', () => goTo('/public'), () => goTo('/home')],
    ['account', () => { t.activeUserKey.value = BOB }, () => { t.activeUserKey.value = ALICE }],
  ])('after a move to another %s', (_, leave, comeBack) => {
    beforeEach(() => {
      t.activeUserKey.value = ALICE
      t.press({ old: true })
      leave()
      t.composes.length = 0
    })

    it('drops the old press', async () => {
      t.settle[0]!.ok()
      await t.flush()
      expect(t.composes).toEqual([])
    })

    it('does not bring it back when the reader returns', async () => {
      comeBack()
      t.settle[0]!.ok()
      await t.flush()
      expect(t.composes).toEqual([])
    })

    it('opens a new press there', async () => {
      const detail = { fresh: true }
      t.press(detail)
      t.composes.length = 0
      t.settle[0]!.ok()
      await t.flush()
      expect(t.composes).toEqual([detail])
    })
  })

  it('says so when a press cannot load it, and the next press tries again', async () => {
    t.activeUserKey.value = ALICE
    t.press({})
    t.settle[0]!.fail()
    await t.flush()
    expect(t.toasts).toEqual([{ kind: 'error', message: expect.stringContaining('Could not open the composer') }])
    t.press({})
    expect(t.load).toHaveBeenCalledTimes(2)
  })
})

describe('a failed background load and the stale-build reload', () => {
  let t: Awaited<ReturnType<typeof setup>>
  let seen: unknown[]
  // As Vite does: the event, then the rejection with the same error.
  const preloadError = (payload: unknown) =>
    t.target.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload }))
  const task = () => new Promise((r) => setTimeout(r, 0))

  beforeEach(async () => {
    t = await setup()
    seen = []
    t.target.addEventListener('vite:preloadError', (e) => seen.push((e as Event & { payload: unknown }).payload))
    t.activeUserKey.value = ALICE
    t.idle[0]!()
  })
  afterEach(() => { t.activeUserKey.value = null })

  it('hides its own failure', async () => {
    const err = loadError()
    preloadError(err)
    t.settle[0]!.fail(err)
    await task()
    expect(seen).toEqual([])
  })

  it('passes on the failure of another chunk, once', async () => {
    const other = loadError()
    preloadError(other)
    await task()
    expect(seen).toHaveLength(1)
    expect(seen[0]).toBe(other)
  })

  it.each([
    ['a press', () => { t.press({}) }],
    ['a redraft', () => { void t.composer.composerReady(t.load) }],
  ])('hides nothing while %s waits for the dialog', (_, ask) => {
    ask()
    const err = loadError()
    preloadError(err)
    expect(seen).toEqual([err])
    t.settle.forEach((s) => s.fail(err))
  })
})
