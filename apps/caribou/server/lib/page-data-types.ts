import type { Status, Account } from '@beatzball/caribou-mastodon-client'

export interface ShellInfo {
  instance: string | null
  /**
   * Where `instance` came from: the instance cookie, or the page's path
   * (`/@name@host`). Absent when there is none. The client uses it to heal a
   * cookie that names another server than the active account's.
   */
  source?: 'cookie' | 'path'
}

export type AuthRequired = { kind: 'auth-required' }
/** `missing`: what the address names is not there, as opposed to a failed read. */
export type Failed       = { kind: 'error'; message: string; missing?: true }

// `refused`: the instance (`shell.instance`) does not give this server the
// feed without a token (`isFeedRefusal`). The browser asks with the reader's.
// `needsToken`: it said so; else it may block this server.
export type TimelinePageData =
  | AuthRequired
  | Failed
  | { kind: 'refused'; needsToken: boolean }
  | {
      kind: 'ok'
      statuses: Status[]
      nextCursor: string | null
    }

export type ProfilePageData =
  | AuthRequired
  | Failed
  | {
      kind: 'ok'
      account: Account
      statuses: Status[]
      /** The pinned posts (first page of Posts only); none is in `statuses`. */
      pinned?: Status[]
      nextCursor: string | null
      tab: 'posts' | 'replies' | 'media'
      /** An older page (`?max_id=`): with no posts, it says "No older posts". */
      older?: boolean
    }

export type ThreadPageData =
  | AuthRequired
  | Failed
  | {
      kind: 'ok'
      focused: Status
      ancestors: Status[]
      descendants: Status[]
      /** The post was read but its context was not: both lists are empty. */
      contextFailed?: boolean
    }

export type AuthRequiredOnlyPageData = AuthRequired
export type StubPageData = Record<string, never>

export type WithShell<T> = T & { shell: ShellInfo }
