import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ALICE = 'alice@example.social'
const BOB = 'bob@example.social'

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
  const settle: { ok: () => void; fail: () => void }[] = []
  const load = vi.fn(() => new Promise<void>((resolve, reject) => {
    settle.push({ ok: resolve, fail: () => reject(new TypeError('Failed to fetch dynamically imported module')) })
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

  it('sends an early press again once the dialog is there, with its detail, and only the first', async () => {
    t.activeUserKey.value = ALICE
    const detail = { inReplyTo: { id: '1' } }
    t.press(detail)
    t.press({ second: true })
    expect(t.load).toHaveBeenCalledTimes(1)
    t.composes.length = 0
    t.settle[0]!.ok()
    await t.flush()
    expect(t.composes).toEqual([detail])
    expect(t.composes[0]).toBe(detail)
  })

  it.each([
    ['page', () => { t.target.location.href = 'https://caribou.example/public' }],
    ['account', () => { t.activeUserKey.value = BOB }],
  ])('drops an early press after a change of %s', async (_, change) => {
    t.activeUserKey.value = ALICE
    t.press({})
    t.composes.length = 0
    change()
    t.settle[0]!.ok()
    await t.flush()
    expect(t.composes).toEqual([])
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

  it('hides a failed background load from the stale-build reload, but not one a press waits for', async () => {
    const reload = vi.fn()
    t.target.addEventListener('vite:preloadError', reload)
    const fail = () => t.target.dispatchEvent(new Event('vite:preloadError'))
    t.activeUserKey.value = ALICE
    t.idle[0]!()
    fail()
    expect(reload).not.toHaveBeenCalled()
    t.press({})
    fail()
    expect(reload).toHaveBeenCalledTimes(1)
    t.settle.forEach((s) => s.fail())
    await t.flush()
    fail()
    expect(reload).toHaveBeenCalledTimes(2)
  })
})
