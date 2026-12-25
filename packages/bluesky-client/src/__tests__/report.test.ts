import { BSKY_LABELER_DID } from '@atproto/api'
import { describe, expect, it, vi } from 'vitest'
import { createActions, REPORT_SERVICE_DID, type BlueskyActionsAgent } from '../actions.js'

const POST = 'at://did:plc:bob/app.bsky.feed.post/3kpost'
const PROXY = { encoding: 'application/json', headers: { 'atproto-proxy': `${BSKY_LABELER_DID}#atproto_labeler` } }

function setup() {
  const createReport = vi.fn(async () => ({ data: {} }))
  const agent = { did: 'did:plc:reader', com: { atproto: { repo: {}, moderation: { createReport } } } } as unknown as BlueskyActionsAgent
  return { createReport, actions: createActions(agent, (fn) => fn()) }
}

describe('report', () => {
  it("goes to the SDK's own Bluesky moderation service", () => {
    expect(REPORT_SERVICE_DID).toBe(BSKY_LABELER_DID)
  })

  it('a post is named by its AT URI and CID, and the header names the service', async () => {
    const { actions, createReport } = setup()
    await actions.report({
      accountId: 'did:plc:bob', reason: 'rude', comment: 'insults',
      status: { id: POST, bluesky: { uri: POST, cid: 'bafypost', likeUri: null, repostUri: null } },
    })
    expect(createReport.mock.calls).toEqual([[{
      reasonType: 'com.atproto.moderation.defs#reasonRude', reason: 'insults',
      subject: { $type: 'com.atproto.repo.strongRef', uri: POST, cid: 'bafypost' },
    }, PROXY]])
  })

  it('an account is named by its DID, with no reason text when the reader wrote none', async () => {
    const { actions, createReport } = setup()
    await actions.report({ accountId: 'did:plc:bob', reason: 'spam', comment: '' })
    expect(createReport.mock.calls).toEqual([[{
      reasonType: 'com.atproto.moderation.defs#reasonSpam',
      subject: { $type: 'com.atproto.admin.defs#repoRef', did: 'did:plc:bob' },
    }, PROXY]])
  })

  it('a post with no CID is refused and nothing is sent', async () => {
    const { actions, createReport } = setup()
    await expect(actions.report({ accountId: 'did:plc:bob', reason: 'spam', comment: '', status: { id: 'x' } })).rejects.toThrow()
    expect(createReport).not.toHaveBeenCalled()
  })
})
