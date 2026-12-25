import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Account, CaribouClient, Status } from '@beatzball/caribou-mastodon-client'
import { activeUserKey } from '@beatzball/caribou-state'
import type { CaribouReportDialog, ReportSubject } from '../caribou-report-dialog.js'
import '../caribou-report-dialog.js'

const account = (acct: string, over: object = {}) => ({ id: '42', acct, username: 'bob', displayName: 'Bob', ...over }) as unknown as Account
const BSKY = account('bob.example.com', { id: 'did:plc:bob', bluesky: { did: 'did:plc:bob', handleInvalid: false } })
const post = { id: '7', content: '' } as unknown as Status

let report: ReturnType<typeof vi.fn>
let toasts: { kind: string; message: string }[] = []
const onToast = (e: Event) => { toasts.push((e as CustomEvent).detail) }

async function open(subject: ReportSubject) {
  const el = document.createElement('caribou-report-dialog') as CaribouReportDialog
  el.subject = subject
  el.client = { report } as unknown as CaribouClient
  el.server = 'example.social'
  document.body.append(el)
  const closed = vi.fn()
  void el.show().then(closed)
  await el.updateComplete
  await Promise.resolve()
  const $ = <T extends HTMLElement>(s: string) => el.renderRoot.querySelector<T>(s)
  const send = async () => {
    $('caribou-button.send')!.click()
    await new Promise((r) => setTimeout(r, 0))
    await el.updateComplete
  }
  return { el, closed, $, send, text: () => $('dialog')!.textContent!.replace(/\s+/g, ' ') }
}

beforeEach(() => {
  report = vi.fn(async () => {})
  toasts = []
  window.addEventListener('caribou:toast', onToast)
})
afterEach(() => {
  window.removeEventListener('caribou:toast', onToast)
  document.body.replaceChildren()
  activeUserKey.value = null
})

describe('<caribou-report-dialog>', () => {
  it("names the reader's server, and offers a copy only for an account elsewhere", async () => {
    const local = await open({ account: account('bob') })
    expect(local.text()).toContain('This report goes to the moderators of example.social, your server. They can see that you sent it.')
    expect(local.$('input[name="forward"]')).toBeNull()
    const remote = await open({ account: account('bob@other.example') })
    expect(remote.text()).toContain('Also send a copy, without your name, to the moderators of other.example')
    expect(remote.$<HTMLInputElement>('input[name="forward"]')!.checked).toBe(false)
  })

  it("names Bluesky's service, with its own reasons and no copy", async () => {
    const d = await open({ account: BSKY })
    expect(d.text()).toContain('This report goes to Bluesky’s moderation service. They can see that you sent it.')
    expect(d.el.renderRoot.querySelectorAll('input[type="radio"]')).toHaveLength(6)
    expect(d.$('input[name="forward"]')).toBeNull()
  })

  it('sends nothing until a reason is chosen, then sends what the reader chose, once', async () => {
    const d = await open({ account: account('bob@other.example'), status: post })
    await d.send()
    expect(report).not.toHaveBeenCalled()
    expect(d.$('[role="alert"]')!.textContent).toBe('Choose what is wrong first.')
    d.$<HTMLInputElement>('input[value="spam"]')!.checked = true
    d.$<HTMLInputElement>('input[name="forward"]')!.checked = true
    d.$<HTMLTextAreaElement>('textarea')!.value = '  ads  '
    d.$('caribou-button.send')!.click()
    await d.send()
    expect(report.mock.calls).toEqual([[{ accountId: '42', status: { id: '7' }, reason: 'spam', comment: 'ads', forward: true }]])
    expect(toasts).toEqual([{ kind: 'info', message: 'Report sent to the moderators of example.social.' }])
    expect(d.closed).toHaveBeenCalled()
  })

  it('a failure stays in the dialog with what the reader wrote', async () => {
    report.mockRejectedValueOnce(new Error('offline'))
    const d = await open({ account: account('bob') })
    d.$<HTMLInputElement>('input[value="other"]')!.checked = true
    d.$<HTMLTextAreaElement>('textarea')!.value = 'words'
    await d.send()
    expect(d.$('[role="alert"]')!.textContent).toBe('Could not send the report. Try again.')
    expect(d.$<HTMLTextAreaElement>('textarea')!.value).toBe('words')
    expect(d.closed).not.toHaveBeenCalled()
    await d.send()
    expect(report).toHaveBeenCalledTimes(2)
    expect(d.closed).toHaveBeenCalled()
  })

  it('Cancel sends nothing', async () => {
    const d = await open({ account: account('bob') })
    d.$<HTMLInputElement>('input[value="spam"]')!.checked = true
    d.$('caribou-button.cancel')!.click()
    await new Promise((r) => setTimeout(r, 0))
    expect(d.closed).toHaveBeenCalled()
    expect(report).not.toHaveBeenCalled()
  })
})
