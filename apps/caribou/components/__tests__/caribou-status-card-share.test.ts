import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Status } from '@beatzball/caribou-mastodon-client'
import '../caribou-status-card.js'
import type { CaribouStatusCard } from '../caribou-status-card.js'

// #358: "Copy link" and "Share" in the post menu.

const URL_ = 'https://example.social/@alice/1'
const POST = {
  id: '1', content: '<p>hi</p>', createdAt: '2026-04-28T12:00:00Z', visibility: 'public', url: URL_,
  account: { id: '1', acct: 'alice', username: 'alice', displayName: 'Alice', avatar: '', avatarStatic: '',
             url: 'https://example.social/@alice' },
  favouritesCount: 0, reblogsCount: 0, repliesCount: 0, mediaAttachments: [],
} as unknown as Status

async function mount(status: Status = POST) {
  const el = document.createElement('caribou-status-card') as CaribouStatusCard
  el.status = status
  document.body.appendChild(el)
  while (!(await el.updateComplete)) { /* settle */ }
  return el
}
const item = (el: Element, action: string) => el.shadowRoot!.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)

let toasts: { kind: string; message: string }[] = []
const onToast = (e: Event) => { toasts.push((e as CustomEvent).detail) }

beforeEach(() => { toasts = []; window.addEventListener('caribou:toast', onToast) })
afterEach(() => {
  window.removeEventListener('caribou:toast', onToast)
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

const stub = (parts: { writeText?: () => Promise<void>; share?: (d: ShareData) => Promise<void> }) =>
  vi.stubGlobal('navigator', {
    userAgent: navigator.userAgent,
    ...(parts.writeText ? { clipboard: { writeText: parts.writeText } } : {}),
    ...(parts.share ? { share: parts.share } : {}),
  })

describe('<caribou-status-card> post links', () => {
  it('a signed-out reader copies the original post URL and hears that it worked', async () => {
    const writeText = vi.fn(async () => {})
    stub({ writeText })
    const el = await mount()
    item(el, 'copy-link')!.click()
    await vi.waitFor(() => expect(toasts).toEqual([{ kind: 'info', message: 'Link copied' }]))
    expect(writeText).toHaveBeenCalledWith(URL_)
    expect(item(el, 'mute')).toBeNull()
  })

  it('a boost copies the boosted post\'s URL', async () => {
    const writeText = vi.fn(async () => {})
    stub({ writeText })
    const el = await mount({ ...POST, id: '2', url: null, reblog: POST } as unknown as Status)
    item(el, 'copy-link')!.click()
    expect(writeText).toHaveBeenCalledWith(URL_)
  })

  it.each([
    ['refuses', () => Promise.reject(new DOMException('no', 'NotAllowedError'))],
    ['is missing', undefined],
  ])('says so, with the address, when the clipboard %s', async (_, writeText) => {
    stub({ writeText })
    const el = await mount()
    item(el, 'copy-link')!.click()
    await vi.waitFor(() => expect(toasts).toEqual([{ kind: 'error', message: `Could not copy the link: ${URL_}` }]))
  })

  it('has no Share without navigator.share', async () => {
    stub({})
    expect(item(await mount(), 'share')).toBeNull()
  })

  it('shares the URL, and is quiet when the reader cancels', async () => {
    const share = vi.fn(async () => { throw new DOMException('cancel', 'AbortError') })
    stub({ share })
    item(await mount(), 'share')!.click()
    await new Promise((r) => setTimeout(r, 0))
    expect(share).toHaveBeenCalledWith({ url: URL_ })
    expect(toasts).toEqual([])
  })

  it('says so when sharing fails', async () => {
    stub({ share: async () => { throw new DOMException('no', 'NotAllowedError') } })
    item(await mount(), 'share')!.click()
    await vi.waitFor(() => expect(toasts).toEqual([{ kind: 'error', message: 'Could not share the link.' }]))
  })

  it.each([null, 'javascript:alert(1)'])('has no menu for a signed-out post with the URL %j', async (url) => {
    const el = await mount({ ...POST, url } as unknown as Status)
    expect(el.shadowRoot!.querySelector('caribou-menu')).toBeNull()
  })
})
