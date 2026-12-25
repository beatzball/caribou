import { createRestAPIClient, type mastodon } from 'masto'
import type {
  Account, AccountCredentials, AccountRef, BlueskyBlobRef, BlueskyFacet, BlueskyGates, BlueskyOwnPost, BlueskyPostRecord, BlueskyStrongRef, Capabilities, Filter, Instance, List, ListRepliesPolicy,
  MediaAttachment, Notification, NotificationType, Poll, Relationship, ReportInput, SavedFeed, Search,
  Status, StatusEdit, StatusRef, StatusWriteAck, RelationshipWriteAck, StatusSource, StatusVisibility, Tag,
} from './types.js'
// Loads masto-mapping's correction to masto's declarations (see there).
import type {} from './masto-mapping.js'
import type { UserKey } from '@beatzball/caribou-auth'
import { CaribouError } from './caribou-error.js'
import { normalizeError } from './normalize-error.js'
import { createDedup } from './dedup.js'
import type { SessionSource } from './session-source.js'

export interface AccountAbout {
  /** The whole account, where a post carries only a part of it (Bluesky). */
  account: Account | null
  /** People the reader follows who follow the account. `accounts` can hold only the first few. */
  known: { accounts: Account[]; total: number }
}

export type TimelineKind = 'home' | 'local' | 'public' | 'bookmarks'
  | { type: 'hashtag'; tag: string }
  | { type: 'list'; id: string }
  /** A Bluesky custom feed, by its generator's AT URI (#194). */
  | { type: 'feed'; uri: string }

/**
 * How a timeline's posts are ordered: a compare function that sorts two
 * post ids newest first, or null to keep the order the feed sent.
 */
export type TimelineOrder = ((a: string, b: string) => number) | null

export interface CaribouClient {
  userKey: UserKey
  /** What this client's network can do. Fixed for the client's lifetime. */
  readonly capabilities: Readonly<Capabilities>
  /** The order the timeline store keeps `kind` in (see `TimelineOrder`). */
  timelineOrder(kind: TimelineKind): TimelineOrder
  /**
   * A page of the timeline. `cursor` is a page's `nextCursor`, passed back
   * as it came: the caller never makes one up. `sinceId` answers the newest
   * page above that post. `minId` answers the page just above it, to page
   * forward without a hole; only a sorted timeline (`timelineOrder`) takes it.
   */
  fetchTimeline(kind: TimelineKind, params?: {
    sinceId?: string
    minId?: string
    cursor?: string
    limit?: number
  }): Promise<TimelinePage>
  fetchStatus(statusId: string): Promise<Status>
  /**
   * Several statuses in one request (`GET /api/v1/statuses?id[]=`,
   * Mastodon 4.3+), at most 20 ids. Unknown or hidden ids are left out. An
   * older server answers 404.
   */
  fetchStatuses(statusIds: readonly string[]): Promise<Status[]>
  fetchThread(statusId: string): Promise<{
    ancestors: Status[]
    descendants: Status[]
  }>
  lookupAccount(handle: string): Promise<Account>
  verifyCredentials(): Promise<AccountCredentials>
  /** A profile tab. Only the first page of `posts` has `pinned`. */
  fetchAccountStatuses(
    accountId: string,
    params: { tab: 'posts' | 'replies' | 'media'; cursor?: string; limit?: number },
  ): Promise<ProfilePage>

  // Status actions. Each takes the post's ref (`statusRef`) and resolves to
  // the post itself as the server now has it, never the reblog wrapper
  // `reblog` creates. The result carries the record refs the write made.
  // Bluesky answers a `StatusWriteAck` instead: no post, only the slot.
  favourite(ref: StatusRef): Promise<Status | StatusWriteAck>
  unfavourite(ref: StatusRef): Promise<Status | StatusWriteAck>
  reblog(ref: StatusRef): Promise<Status | StatusWriteAck>
  unreblog(ref: StatusRef): Promise<Status | StatusWriteAck>
  bookmark(ref: StatusRef): Promise<Status | StatusWriteAck>
  unbookmark(ref: StatusRef): Promise<Status | StatusWriteAck>

  // Relationships (follow / unfollow). Each write takes the account's ref
  // (`accountRef`), so an undo can name the record the earlier write made.
  // Bluesky answers a `RelationshipWriteAck`: the flags and refs it changed.
  fetchRelationships(accountIds: readonly string[]): Promise<Relationship[]>
  /** What the side bar says about a post's writer, beside the relationship. */
  fetchAbout(accountId: string): Promise<AccountAbout>
  /** The reader's private note about an account; '' removes it. Bluesky has none, so its client leaves this out. */
  setNote?(accountId: string, note: string): Promise<Relationship>
  follow(ref: AccountRef): Promise<Relationship | RelationshipWriteAck>
  unfollow(ref: AccountRef): Promise<Relationship | RelationshipWriteAck>
  // Mute and block. Each resolves to the relationship as the server now has
  // it. A mute hides the account's notifications too.
  mute(ref: AccountRef): Promise<Relationship | RelationshipWriteAck>
  unmute(ref: AccountRef): Promise<Relationship | RelationshipWriteAck>
  block(ref: AccountRef): Promise<Relationship | RelationshipWriteAck>
  unblock(ref: AccountRef): Promise<Relationship | RelationshipWriteAck>
  /**
   * Reports an account or a post. Mastodon: to the moderators of the
   * reader's own server. Bluesky: to Bluesky's moderation service.
   */
  report(input: ReportInput): Promise<void>
  /** The muted accounts, newest first. Pages by the cursor in `nextCursor`. */
  fetchMutes(params?: { cursor?: string; limit?: number }): Promise<AccountPage>
  /** The blocked accounts, newest first. Pages by the cursor in `nextCursor`. */
  fetchBlocks(params?: { cursor?: string; limit?: number }): Promise<AccountPage>
  /**
   * The accounts that follow an account, or that it follows, newest first.
   * Pages by the cursor in `nextCursor`. A Mastodon account can hide both
   * lists: the server then answers an empty page, not an error.
   */
  fetchFollows(accountId: string, kind: FollowsKind, params?: { cursor?: string; limit?: number }): Promise<AccountPage>
  /** The reader's filters (filters v2). An older server answers 404. */
  fetchFilters(): Promise<Filter[]>

  // Hashtags. `following` on the result says whether the reader follows it.
  fetchTag(name: string): Promise<Tag>
  followTag(name: string): Promise<Tag>
  unfollowTag(name: string): Promise<Tag>

  // Lists. Only the reader's own lists; an account must be one the reader
  // follows before the server lets it join a list.
  fetchLists(): Promise<List[]>
  fetchList(id: string): Promise<List>
  createList(input: ListInput): Promise<List>
  updateList(id: string, input: ListInput): Promise<List>
  deleteList(id: string): Promise<void>
  /** Every member of the list: the pages the Link header names, in order. */
  fetchListAccounts(id: string): Promise<Account[]>
  addListAccounts(id: string, accountIds: readonly string[]): Promise<void>
  removeListAccounts(id: string, accountIds: readonly string[]): Promise<void>
  /** The reader's lists that hold the account. */
  fetchAccountLists(accountId: string): Promise<List[]>

  // Compose. Writes bypass dedup: two posts with the same text are two posts.
  createStatus(params: CreateStatusInput, opts?: { idempotencyKey?: string }): Promise<Status>
  /** Resolves once the server has processed the file and it has a `url`. */
  uploadMedia(file: Blob, opts?: UploadMediaOpts): Promise<MediaAttachment>
  fetchMedia(id: string): Promise<MediaAttachment>
  /** Polls an uploaded attachment until it has a `url`. */
  waitForMedia(id: string, opts?: WaitForMediaOpts): Promise<MediaAttachment>
  updateMedia(id: string, params: { description: string }): Promise<MediaAttachment>
  fetchInstance(): Promise<Instance>

  // Bluesky compose (#189). Only the Bluesky client has these; a Mastodon
  // client leaves them out. Rules: `packages/bluesky-client` README, "Compose".
  /** A new record key (a TID) for a post that is about to be sent. */
  blueskyNextRkey?(): Promise<string>
  /** The facets of `text`: links, mentions resolved to DIDs, tags. */
  blueskyDetectFacets?(text: string): Promise<BlueskyFacet[]>
  /** Uploads an image as it is. The caller has made it small enough. */
  blueskyUploadBlob?(file: Blob): Promise<BlueskyBlobRef>
  /**
   * `createRecord` of a post with the given record key. With limits (#199),
   * one `applyWrites` of the post and its thread gate and post gate.
   */
  blueskyCreatePost?(record: BlueskyPostRecord, rkey: string, gates?: BlueskyGates | null): Promise<BlueskyStrongRef>
  /** `getRecord` on the reader's own PDS for that key, or null when there is none. */
  blueskyGetOwnPost?(rkey: string): Promise<BlueskyOwnPost | null>
  /**
   * The limits the reader's post at that key has: its thread gate and post
   * gate records on the PDS (#199). No records is `{ replies: null, quotes: true }`.
   */
  blueskyGetOwnGates?(rkey: string): Promise<BlueskyGates>
  /** `deleteRecord` of the reader's own post (#190). Refuses any other URI. */
  blueskyDeletePost?(uri: string): Promise<void>
  /** The bytes of a blob in the reader's own repo (`com.atproto.sync.getBlob`), for a redraft. */
  blueskyGetBlob?(cid: string): Promise<Blob>

  // Polls. A vote answers with the poll as the server now has it.
  /** Votes on a poll with the indexes of the chosen options. */
  votePoll(pollId: string, choices: readonly number[]): Promise<Poll>
  fetchPoll(pollId: string): Promise<Poll>

  // Edit and delete the reader's own posts.
  /** The post's plain text and content warning, as the author wrote them. */
  fetchStatusSource(statusId: string): Promise<StatusSource>
  /**
   * Replaces the post's text. Mastodon drops every attachment an edit does
   * not list, so pass the ids of the media to keep. Visibility cannot change.
   */
  editStatus(statusId: string, params: EditStatusInput): Promise<Status>
  /** Deletes the post. The answer carries `text`, the source to redraft from. */
  deleteStatus(statusId: string): Promise<Status>
  /** Every version of the post, oldest first, the current one last. */
  fetchStatusHistory(statusId: string): Promise<StatusEdit[]>

  // Notifications. A page ends the list only when its `nextCursor` is null.
  fetchNotifications(params?: FetchNotificationsParams): Promise<NotificationPage>
  /**
   * Grouped notifications (`GET /api/v2/notifications`, Mastodon 4.3+).
   * Favourites, boosts and follows are grouped; every other type comes as
   * a group of one. An older server answers 404 (`not_found`).
   */
  fetchGroupedNotifications(params?: FetchGroupedNotificationsParams): Promise<GroupedNotificationsPage>
  /**
   * The reader's saved feeds, in their order (#194). Bluesky only; read
   * only. Rules: `packages/bluesky-client` README, "Feeds".
   */
  blueskySavedFeeds?(): Promise<SavedFeed[]>
  /** Every account in one notification group (`GET /api/v2/notifications/:group_key/accounts`). */
  fetchNotificationGroupAccounts(groupKey: string): Promise<Account[]>
  /**
   * The server's count of unread notifications. Bluesky only
   * (`app.bsky.notification.getUnreadCount`): Mastodon keeps a local marker.
   */
  getUnreadCount?(): Promise<number>
  /**
   * Tells the server the reader has seen every notification up to `seenAt`
   * (an ISO time). Bluesky only (`app.bsky.notification.updateSeen`). A
   * write: never deduped.
   */
  updateSeen?(seenAt: string): Promise<void>

  /**
   * Accounts, hashtags and posts that match `q` (`GET /api/v2/search`).
   * `resolve` asks the server to fetch a remote URL or handle it does not
   * know yet.
   */
  search(params: SearchInput): Promise<Search>
}

export type FetchGroupedNotificationsParams = Omit<FetchNotificationsParams, 'sinceId'>

/** The notification types the server groups for Caribou. */
export const GROUPED_NOTIFICATION_TYPES = ['favourite', 'reblog', 'follow'] as const

/**
 * One notification group as the server sends it. masto types
 * `sample_account_ids` as a string; it is a list.
 */
export interface NotificationGroupData {
  groupKey: string
  type: string
  /**
   * How many notifications the group has up to the top of this page,
   * older ones included: a running total, not a count for the page.
   */
  notificationsCount: number
  mostRecentNotificationId: string
  pageMinId?: string
  pageMaxId?: string
  latestPageNotificationAt?: string
  /** Some of the newest accounts in the group, newest first. A sample, not all of them. */
  sampleAccountIds: string[]
  statusId?: string | null
}

export interface GroupedNotificationsPage {
  accounts: Account[]
  statuses: Status[]
  notificationGroups: NotificationGroupData[]
  /** The next (older) page, opaque; null on the last one. */
  nextCursor: string | null
}

export type SearchType = 'accounts' | 'hashtags' | 'statuses'

export interface SearchInput {
  q: string
  /** Only this kind of result. Omitted means all three. */
  type?: SearchType
  resolve?: boolean
  limit?: number
  /**
   * Bluesky only: the next page of one kind, from `Search.bluesky`. Needs
   * `type` `accounts` or `statuses`. Mastodon ignores it.
   */
  cursor?: string
}

// Mastodon refuses `resolve` and `offset` without a token (401), so only a
// signed-in search sends them.
function searchQuery(params: SearchInput, signedIn: boolean) {
  return {
    q: params.q,
    ...(params.type ? { type: params.type } : {}),
    ...(signedIn && params.resolve ? { resolve: true } : {}),
    ...(params.limit ? { limit: params.limit } : {}),
  }
}

/**
 * A search on `server` with no token, for a reader who is not signed in.
 * Mastodon answers accounts and hashtags; it finds no posts without a
 * token, and it never resolves a remote URL.
 */
export async function searchPublic(
  server: string, params: Omit<SearchInput, 'resolve'>,
): Promise<Search> {
  try {
    const c = createRestAPIClient({ url: `https://${server}` })
    return await c.v2.search.list(searchQuery(params, false))
  } catch (err) {
    throw normalizeError(err)
  }
}

/** An account by its name on `server`, with no token. */
export async function lookupAccountPublic(server: string, acct: string): Promise<Account> {
  try {
    return await createRestAPIClient({ url: `https://${server}` }).v1.accounts.lookup({ acct })
  } catch (err) {
    throw normalizeError(err)
  }
}

/** `fetchFollows` on `server` with no token, for a reader who is not signed in. */
export async function fetchFollowsPublic(
  server: string, accountId: string, kind: FollowsKind, params: { cursor?: string; limit?: number } = {},
): Promise<AccountPage> {
  try {
    return await followsPage(createRestAPIClient({ url: `https://${server}` }), accountId, kind, params)
  } catch (err) {
    throw normalizeError(err)
  }
}

export interface FetchNotificationsParams {
  /** Only these types. Omitted or empty means every type. */
  types?: readonly NotificationType[]
  sinceId?: string
  /**
   * Bluesky: the `indexedAt` of the `sinceId` notification. The catch-up
   * stops at the first notification older than it, also when that one is
   * gone. Mastodon ignores it.
   */
  sinceAt?: string
  /** The page just newer than this id; use it to page forward without a gap. */
  minId?: string
  maxId?: string
  /** A page's `nextCursor`, passed back as it came. */
  cursor?: string
  limit?: number
}

/**
 * A page of results. `nextCursor` names the next page, or is null on the
 * last one. It is opaque: the caller keeps it and passes it back as
 * `cursor`, and never derives it from the items. A Mastodon timeline's
 * cursor is its last status id; bookmarks, mutes and blocks page by an id
 * the Link header names; another network pages by a token of its own.
 */
export type Page<T> = T[] & { nextCursor: string | null }

/** A page of a timeline or of a profile's posts. */
export type TimelinePage = Page<Status>

/**
 * A page of a profile. `pinned`: the posts the account pinned, in its order;
 * they are not among the page's items. Left out when there are none.
 */
export type ProfilePage = TimelinePage & { pinned?: Status[] }

/** Puts `pinned` on a page and takes those posts out of its items. The cursor stays. */
export function withPinned(page: TimelinePage, pinned: Status[]): ProfilePage {
  if (pinned.length === 0) return page
  const ids = new Set(pinned.map((s) => s.id))
  return Object.assign(page.filter((s) => !ids.has(s.id)), { nextCursor: page.nextCursor, pinned })
}

/** A page of accounts (mutes, blocks, follower lists). */
export type AccountPage = Page<Account>

/** How long a profile that is ready waits for its pinned posts. */
const PINS_WAIT_MS = 1000

/**
 * The posts of a `pinned=true` answer. They are extra: an answer that fails,
 * is late or has a bad shape costs the pins, never the page. Ask first, then
 * call this when the page itself is there: the wait starts at the call.
 */
export async function pinsInTime(asked: Promise<unknown>): Promise<Status[]> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<null>((resolve) => { timer = setTimeout(resolve, PINS_WAIT_MS, null) })
  const answer = await Promise.race([asked.catch(() => null), late])
  clearTimeout(timer)
  if (!Array.isArray(answer)) return []
  return (answer as (Status | null)[]).filter((s): s is Status => typeof s?.id === 'string' && !!s.account)
}

/** Which list: who follows the account, or whom it follows. */
export type FollowsKind = 'followers' | 'following'

/**
 * A page of single notifications. A Bluesky page also says what it read,
 * skipped notifications included: the newest `indexedAt` and whether any
 * was unread (the seen hint for `updateSeen`).
 */
export type NotificationPage = Page<Notification> & {
  /** `newestUri`: the URI of the notification at `newestAt` (the raw top). */
  bluesky?: { newestAt: string | null; newestUri?: string | null; unread: boolean }
}

// Mastodon ids are numbers in a string; a longer one is newer. Comparing
// them as numbers would lose precision past 2^53.
function compareIds(a: string, b: string): number {
  if (a.length !== b.length) return a.length - b.length
  return a < b ? -1 : a > b ? 1 : 0
}

// Mastodon pages most timelines by status id: the next page starts below
// the last post. An empty page is the end.
function pageByLastId(statuses: Status[]): TimelinePage {
  return Object.assign(statuses, { nextCursor: statuses[statuses.length - 1]?.id ?? null })
}

// A list's fields. `exclusive` (Mastodon 4.2+) keeps the members' posts out
// of the home timeline; an older server ignores it. Unset fields are not sent.
export interface ListInput {
  title: string
  repliesPolicy?: ListRepliesPolicy
  exclusive?: boolean
}

// A safety stop for a list with very many members: 80 per page.
const MAX_LIST_ACCOUNT_PAGES = 50

export interface WaitForMediaOpts {
  pollIntervalMs?: number
  timeoutMs?: number
}

export interface UploadMediaOpts extends WaitForMediaOpts {
  description?: string
}

// The upload itself succeeded; only the server's processing outlasted the
// wait. `mediaId` lets a retry go back to waiting instead of uploading again.
export class MediaProcessingTimeout extends CaribouError {
  readonly mediaId: string
  constructor(mediaId: string) {
    super('server_error', 'media processing timed out')
    this.mediaId = mediaId
  }
}

export interface CreateStatusInput {
  status: string
  spoilerText?: string
  visibility: StatusVisibility
  inReplyToId?: string
  mediaIds?: string[]
  sensitive?: boolean
  language?: string
  /** A poll. Mastodon refuses a post with both a poll and media. */
  poll?: CreatePollInput
}

export interface CreatePollInput {
  options: readonly string[]
  /** Seconds the poll stays open. */
  expiresIn: number
  multiple?: boolean
  /** Hide the counts until the poll ends. */
  hideTotals?: boolean
}

export interface EditStatusInput {
  status: string
  spoilerText: string
  sensitive?: boolean
  language?: string | null
  mediaIds: readonly string[]
}

/** What Mastodon supports. `maxChars` and `maxImages` are its defaults; the server can say others. */
export const MASTODON_CAPABILITIES: Readonly<Capabilities> = Object.freeze({
  network: 'mastodon',
  localTimeline: true,
  publicTimeline: true,
  visibility: true,
  contentWarningText: true,
  polls: true,
  edit: true,
  customEmoji: true,
  followTags: true,
  privateLists: true,
  serverFilters: true,
  maxChars: 500,
  maxBytes: null,
  maxImages: 4,
  maxImageBytes: null,
  readLagMs: 0,
})

// Mastodon ids are numbers too large for a double, sent as strings. A longer
// id is a larger number; ids of one length compare as text.
function newerFirst(a: string, b: string): number {
  if (a.length !== b.length) return b.length - a.length
  return a < b ? 1 : a > b ? -1 : 0
}

/**
 * Mastodon's timeline order: newest first by post id. Bookmarks run in the
 * order they were made, not by post id, so they keep the server's order.
 */
export function mastodonTimelineOrder(kind: TimelineKind): TimelineOrder {
  return kind === 'bookmarks' ? null : newerFirst
}

export function createCaribouClient(userKey: UserKey, session: SessionSource): CaribouClient {
  const dedup = createDedup()

  function rest(): mastodon.rest.Client {
    const s = session.get()
    if (!s) throw new CaribouError('unauthorized', 'no active session')
    return createRestAPIClient({ url: `https://${s.server}`, accessToken: s.token })
  }

  async function run<T>(key: string, fn: (c: mastodon.rest.Client) => Promise<T>): Promise<T> {
    return guard(() => dedup.run(key, () => fn(rest())))
  }

  // Writes skip dedup. Two calls are two intents: a favourite and the
  // unfavourite that follows it must both reach the server, and a shared
  // key would hand the second caller the first one's result.
  async function write<T>(fn: (c: mastodon.rest.Client) => Promise<T>): Promise<T> {
    return guard(() => fn(rest()))
  }

  async function guard<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn()
    } catch (err) {
      const norm = normalizeError(err)
      if (norm.code === 'unauthorized') session.onUnauthorized()
      throw norm
    }
  }

  // Video can take minutes to transcode on a busy server.
  async function waitForMedia(
    id: string, { pollIntervalMs = 1000, timeoutMs = 5 * 60_000 }: WaitForMediaOpts = {},
  ): Promise<MediaAttachment> {
    const deadline = Date.now() + timeoutMs
    for (;;) {
      if (Date.now() >= deadline) throw new MediaProcessingTimeout(id)
      await new Promise((r) => setTimeout(r, pollIntervalMs))
      const media = await run(`media:${id}`, (c) => c.v1.media.$select(id).fetch())
      if (media.url) return media
    }
  }

  // Mastodon pages bookmarks by bookmark id, not status id, and names the
  // next page only in the Link header. That id is the page's cursor.
  async function fetchBookmarkTimeline(
    c: mastodon.rest.Client, params: { sinceId?: string; cursor?: string; limit?: number },
  ): Promise<TimelinePage> {
    // Bookmarks are not polled; a since_id would be a status id here too.
    if (params.sinceId) return Object.assign([], { nextCursor: null })
    const res = await c.v1.bookmarks.list.$raw({
      ...(params.cursor ? { maxId: params.cursor } : {}),
      ...(params.limit ? { limit: params.limit } : {}),
    })
    return Object.assign(res.data, { nextCursor: nextCursorFromLink(res.headers.get('link')) })
  }

  async function fetchAccountPage(
    kind: 'mutes' | 'blocks', params: { cursor?: string; limit?: number },
  ): Promise<AccountPage> {
    return run(`${kind}:${params.cursor ?? ''}:${params.limit ?? ''}`, async (c) => {
      const query = {
        ...(params.cursor ? { maxId: params.cursor } : {}),
        ...(params.limit ? { limit: params.limit } : {}),
      }
      const res = kind === 'mutes'
        ? await c.v1.mutes.list.$raw(query)
        : await c.v1.blocks.list.$raw(query)
      return Object.assign(res.data, { nextCursor: nextCursorFromLink(res.headers.get('link')) })
    })
  }

  return {
    userKey,
    capabilities: MASTODON_CAPABILITIES,
    timelineOrder: mastodonTimelineOrder,
    async fetchTimeline(kind, params = {}) {
      const key = `timeline:${JSON.stringify(kind)}:${JSON.stringify(params)}`
      return run(key, async (c) => {
        const listParams = {
          ...(params.sinceId ? { sinceId: params.sinceId } : {}),
          ...(params.minId ? { minId: params.minId } : {}),
          ...(params.cursor ? { maxId: params.cursor } : {}),
          ...(params.limit ? { limit: params.limit } : {}),
        }
        if (kind === 'home')   return pageByLastId(await c.v1.timelines.home.list(listParams))
        if (kind === 'local')  return pageByLastId(await c.v1.timelines.public.list({ ...listParams, local: true }))
        if (kind === 'public') return pageByLastId(await c.v1.timelines.public.list(listParams))
        if (kind === 'bookmarks') return fetchBookmarkTimeline(c, params)
        if (kind.type === 'hashtag') return pageByLastId(await c.v1.timelines.tag.$select(encodeURIComponent(kind.tag)).list(listParams))
        if (kind.type === 'feed')    throw new CaribouError('not_found', 'Mastodon has no custom feeds')
        if (kind.type === 'list')    return pageByLastId(await c.v1.timelines.list.$select(encodeURIComponent(kind.id)).list(listParams))
        throw new CaribouError('unknown', `unhandled timeline kind: ${JSON.stringify(kind)}`)
      })
    },
    async fetchStatus(statusId) {
      return run(`status:${statusId}`, (c) => c.v1.statuses.$select(statusId).fetch())
    },
    async fetchStatuses(statusIds) {
      // masto 7 has no typed method for this endpoint; its client builds
      // the path from the property names, so `statuses.list` is
      // `GET /api/v1/statuses`, with the query and the answer camel-cased.
      type StatusList = { list(params: { id: string[] }): Promise<Status[]> }
      return run(`statuses:${statusIds.join(',')}`, async (c) =>
        (c.v1.statuses as unknown as StatusList).list({ id: [...statusIds] }))
    },
    async fetchThread(statusId) {
      return run(`thread:${statusId}`, (c) => c.v1.statuses.$select(statusId).context.fetch())
    },
    async verifyCredentials() {
      return run('verify-credentials', (c) => c.v1.accounts.verifyCredentials())
    },
    async lookupAccount(handle) {
      return run(`account-lookup:${handle}`, (c) =>
        c.v1.accounts.lookup({ acct: handle }),
      )
    },
    async fetchAccountStatuses(accountId, { tab, cursor, limit }) {
      const key = `acct-statuses:${accountId}:${tab}:${cursor ?? ''}:${limit ?? ''}`
      return run(key, async (c) => {
        const { statuses } = c.v1.accounts.$select(accountId)
        // Both at once. A failure is no pins, also when the list fails first.
        const pins = tab === 'posts' && !cursor
          ? Promise.resolve(statuses.list({ pinned: true })).catch(() => null) : null
        const page = pageByLastId(await statuses.list({
          ...(tab === 'posts' ? { excludeReplies: true } : {}),
          ...(tab === 'media' ? { onlyMedia: true } : {}),
          ...(cursor ? { maxId: cursor } : {}),
          ...(limit ? { limit } : {}),
        }))
        return pins ? withPinned(page, await pinsInTime(pins)) : page
      })
    },

    // --- status actions ---
    async favourite({ id }) {
      return write((c) => c.v1.statuses.$select(id).favourite())
    },
    async unfavourite({ id }) {
      return write((c) => c.v1.statuses.$select(id).unfavourite())
    },
    async reblog({ id }) {
      // Mastodon answers a boost with the new wrapper status; the caller
      // wants the post it wraps, with `reblogged` and the count updated.
      const wrapper = await write((c) => c.v1.statuses.$select(id).reblog())
      return wrapper.reblog ?? wrapper
    },
    async unreblog({ id }) {
      return write((c) => c.v1.statuses.$select(id).unreblog())
    },
    async bookmark({ id }) {
      return write((c) => c.v1.statuses.$select(id).bookmark())
    },
    async unbookmark({ id }) {
      return write((c) => c.v1.statuses.$select(id).unbookmark())
    },

    // --- relationships ---
    async fetchRelationships(accountIds) {
      return run(`relationships:${accountIds.join(',')}`, (c) =>
        c.v1.accounts.relationships.fetch({ id: [...accountIds] }),
      )
    },
    async fetchAbout(accountId) {
      return run(`about:${accountId}`, async (c) => {
        // masto's type asks for a bare list, which it sends as `?0=…`; the API reads `id[]`.
        const ids = { id: [accountId] } as unknown as string[]
        const [found] = await c.v1.accounts.familiarFollowers.fetch(ids)
        const accounts = found?.accounts ?? []
        return { account: null, known: { accounts, total: accounts.length } }
      })
    },
    async setNote(accountId, note) {
      return write((c) => c.v1.accounts.$select(accountId).note.create({ comment: note }))
    },
    async follow({ id }) {
      return write((c) => c.v1.accounts.$select(id).follow())
    },
    async unfollow({ id }) {
      return write((c) => c.v1.accounts.$select(id).unfollow())
    },
    async mute({ id }) {
      return write((c) => c.v1.accounts.$select(id).mute({ notifications: true }))
    },
    async unmute({ id }) {
      return write((c) => c.v1.accounts.$select(id).unmute())
    },
    async block({ id }) {
      return write((c) => c.v1.accounts.$select(id).block())
    },
    async unblock({ id }) {
      return write((c) => c.v1.accounts.$select(id).unblock())
    },
    async report({ accountId, status, reason, comment, forward }) {
      await write((c) => c.v1.reports.create({
        accountId,
        ...(status ? { statusIds: [status.id] } : {}),
        comment,
        forward: forward === true,
        category: reason === 'spam' ? 'spam' : reason === 'rules' ? 'violation' : 'other',
      }))
    },
    async fetchMutes(params = {}) {
      return fetchAccountPage('mutes', params)
    },
    async fetchBlocks(params = {}) {
      return fetchAccountPage('blocks', params)
    },
    async fetchFollows(accountId, kind, params = {}) {
      return run(`${kind}:${accountId}:${params.cursor ?? ''}:${params.limit ?? ''}`,
        (c) => followsPage(c, accountId, kind, params))
    },
    async fetchFilters() {
      return run('filters', async (c) => c.v2.filters.list())
    },

    // --- tags ---
    // masto puts the name into the path as it is; a non-ASCII name must be
    // encoded.
    async fetchTag(name) {
      return run(`tag:${name}`, (c) => c.v1.tags.$select(encodeURIComponent(name)).fetch())
    },
    async followTag(name) {
      return write((c) => c.v1.tags.$select(encodeURIComponent(name)).follow())
    },
    async unfollowTag(name) {
      return write((c) => c.v1.tags.$select(encodeURIComponent(name)).unfollow())
    },

    // --- lists ---
    // masto puts an id into the path as it is; each one is encoded, so an
    // id can never leave its path segment.
    async fetchLists() {
      return run('lists', async (c) => c.v1.lists.list())
    },
    async fetchList(id) {
      return run(`list:${id}`, (c) => c.v1.lists.$select(encodeURIComponent(id)).fetch())
    },
    async createList(input) {
      return write((c) => c.v1.lists.create(listBody(input)))
    },
    async updateList(id, input) {
      return write((c) => c.v1.lists.$select(encodeURIComponent(id)).update(listBody(input)))
    },
    async deleteList(id) {
      await write((c) => c.v1.lists.$select(encodeURIComponent(id)).remove())
    },
    async fetchListAccounts(id) {
      return run(`list-accounts:${id}`, async (c) => {
        const all: Account[] = []
        let maxId: string | null = null
        for (let i = 0; i < MAX_LIST_ACCOUNT_PAGES; i++) {
          const res = await c.v1.lists.$select(encodeURIComponent(id)).accounts.list.$raw({
            limit: 80, ...(maxId ? { maxId } : {}),
          })
          all.push(...res.data)
          maxId = nextCursorFromLink(res.headers.get('link'))
          if (!maxId || res.data.length === 0) break
        }
        return all
      })
    },
    async addListAccounts(id, accountIds) {
      await write((c) => c.v1.lists.$select(encodeURIComponent(id)).accounts.create({ accountIds: [...accountIds] }))
    },
    async removeListAccounts(id, accountIds) {
      await write((c) => c.v1.lists.$select(encodeURIComponent(id)).accounts.remove({ accountIds: [...accountIds] }))
    },
    async fetchAccountLists(accountId) {
      return run(`account-lists:${accountId}`, async (c) => c.v1.accounts.$select(encodeURIComponent(accountId)).lists.list())
    },

    async createStatus(params, opts = {}) {
      const { status, mediaIds, poll, ...rest } = params
      // Media and a poll exclude each other; media wins, as Mastodon would
      // refuse the pair.
      const body: mastodon.rest.v1.CreateStatusParams = mediaIds && mediaIds.length > 0
        ? { ...rest, status, mediaIds }
        : { ...rest, status, ...(poll ? { poll: { ...poll, options: [...poll.options] } } : {}) }
      // Mastodon remembers an Idempotency-Key for an hour and answers a
      // repeat with the first post, so a retry after a lost response never
      // posts twice. The caller keeps one key per draft.
      const meta = opts.idempotencyKey
        ? { requestInit: { headers: { 'Idempotency-Key': opts.idempotencyKey } } }
        : undefined
      return write((c) => c.v1.statuses.create(body, meta))
    },
    async uploadMedia(file, opts = {}) {
      // Large files come back 202 with `url: null` while the server
      // transcodes them. masto can wait for that itself, but its wait is
      // not routed through run(), so a 401 mid-wait would skip onUnauthorized.
      const media = await write((c) => c.v2.media.create({
        file,
        ...(opts.description ? { description: opts.description } : {}),
        skipPolling: true,
      }))
      return media.url ? media : waitForMedia(media.id, opts)
    },
    waitForMedia,
    async fetchMedia(id) {
      return run(`media:${id}`, (c) => c.v1.media.$select(id).fetch())
    },
    async updateMedia(id, params) {
      return write((c) => c.v1.media.$select(id).update(params))
    },
    async fetchInstance() {
      return run('instance', (c) => c.v2.instance.fetch())
    },

    // --- polls ---
    async votePoll(pollId, choices) {
      return write((c) => c.v1.polls.$select(encodeURIComponent(pollId)).votes.create({ choices: [...choices] }))
    },
    async fetchPoll(pollId) {
      return run(`poll:${pollId}`, (c) => c.v1.polls.$select(encodeURIComponent(pollId)).fetch())
    },

    // --- edit and delete ---
    async fetchStatusSource(statusId) {
      return run(`status-source:${statusId}`, (c) => c.v1.statuses.$select(statusId).source.fetch())
    },
    async editStatus(statusId, params) {
      const { mediaIds, language, sensitive, ...rest } = params
      const body = {
        ...rest,
        ...(sensitive !== undefined ? { sensitive } : {}),
        ...(language ? { language } : {}),
        ...(mediaIds.length > 0 ? { mediaIds: [...mediaIds] } : {}),
      }
      return write((c) => c.v1.statuses.$select(statusId).update(body as mastodon.rest.v1.UpdateStatusParams))
    },
    async deleteStatus(statusId) {
      return write((c) => c.v1.statuses.$select(statusId).remove())
    },
    async fetchStatusHistory(statusId) {
      return run(`status-history:${statusId}`, async (c) => await c.v1.statuses.$select(statusId).history.list())
    },

    // --- notifications ---
    async fetchNotifications(params = {}) {
      const key = `notifications:${JSON.stringify(params)}`
      // The next page starts below the last one; an empty page is the end.
      return run(key, async (c) => {
        const list = await c.v1.notifications.list({
          ...(params.types && params.types.length > 0 ? { types: params.types } : {}),
          ...(params.sinceId ? { sinceId: params.sinceId } : {}),
          ...(params.minId ? { minId: params.minId } : {}),
          ...(params.cursor ?? params.maxId ? { maxId: params.cursor ?? params.maxId } : {}),
          ...(params.limit ? { limit: params.limit } : {}),
        })
        return Object.assign(list, { nextCursor: list[list.length - 1]?.id ?? null })
      })
    },
    async fetchGroupedNotifications(params = {}) {
      const key = `grouped-notifications:${JSON.stringify(params)}`
      return run(key, async (c) => {
        // masto's group-type union collapses to three members; the server
        // takes any notification type here.
        type Types = mastodon.rest.v2.ListNotificationsParams['types']
        const page = await c.v2.notifications.list({
          groupedTypes: GROUPED_NOTIFICATION_TYPES as unknown as Types,
          expandAccounts: 'full',
          ...(params.types && params.types.length > 0 ? { types: params.types as unknown as Types } : {}),
          ...(params.minId ? { minId: params.minId } : {}),
          ...(params.cursor ?? params.maxId ? { maxId: params.cursor ?? params.maxId } : {}),
          ...(params.limit ? { limit: params.limit } : {}),
        })
        const groups = (page.notificationGroups ?? []) as unknown as NotificationGroupData[]
        // The next page starts below the oldest notification this one
        // covers. No groups is the end.
        let oldest: string | null = null
        for (const g of groups) {
          const low = g.pageMinId ?? g.mostRecentNotificationId
          if (oldest === null || compareIds(low, oldest) < 0) oldest = low
        }
        return {
          accounts: page.accounts ?? [],
          statuses: page.statuses ?? [],
          notificationGroups: groups,
          nextCursor: oldest,
        }
      })
    },
    async fetchNotificationGroupAccounts(groupKey) {
      return run(`notification-group-accounts:${groupKey}`, (c) =>
        c.v2.notifications.$select(encodeURIComponent(groupKey)).accounts.fetch())
    },

    // --- search ---
    async search(params) {
      return run(`search:${JSON.stringify(params)}`, async (c) =>
        c.v2.search.list(searchQuery(params, true)))
    },
  }
}

// masto's own params type has no `repliesPolicy`; it snake-cases every key,
// so the server gets `replies_policy`.
function listBody(input: ListInput): { title: string; exclusive?: boolean } {
  return {
    title: input.title,
    ...(input.repliesPolicy ? { repliesPolicy: input.repliesPolicy } : {}),
    ...(input.exclusive !== undefined ? { exclusive: input.exclusive } : {}),
  }
}

// The next page's id is a follow's, not an account's: only the Link header has it.
async function followsPage(
  c: mastodon.rest.Client, accountId: string, kind: FollowsKind, params: { cursor?: string; limit?: number },
): Promise<AccountPage> {
  const res = await c.v1.accounts.$select(encodeURIComponent(accountId))[kind].list.$raw({
    ...(params.cursor ? { maxId: params.cursor } : {}),
    ...(params.limit ? { limit: params.limit } : {}),
  })
  return Object.assign(res.data, { nextCursor: nextCursorFromLink(res.headers.get('link')) })
}

function nextCursorFromLink(link: string | null): string | null {
  if (!link) return null
  for (const part of link.split(',')) {
    const m = /<([^>]+)>\s*;\s*rel="?next"?/.exec(part)
    if (!m) continue
    try {
      return new URL(m[1]!).searchParams.get('max_id')
    } catch {
      return null
    }
  }
  return null
}
