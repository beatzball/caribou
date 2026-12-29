import { describe, it, expect, vi } from 'vitest'
import type * as H3 from 'nitro/h3'

const sendRedirectMock = vi.fn()

vi.mock('nitro/h3', async () => {
  const actual = await vi.importActual<typeof H3>('nitro/h3')
  return {
    ...actual,
    sendRedirect: sendRedirectMock,
    defineEventHandler: <T,>(fn: T) => fn,
  }
})

describe('/feed redirect route', () => {
  it('issues 301 to /home', async () => {
    sendRedirectMock.mockClear()
    const { default: handler } = await import('../../server/routes/feed.js')
    const event = {} as Parameters<typeof handler>[0]
    await handler(event)
    expect(sendRedirectMock).toHaveBeenCalledWith(event, '/home', 301)
  })
})
