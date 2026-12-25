import { CARD_AVATAR, CARD_PAD, THREAD_LINE_REACH, THREAD_LINE_X } from './_card-geometry.js'
import { LitElement, html, css, nothing, unsafeCSS, type TemplateResult } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { unsafeHTML } from 'lit/directives/unsafe-html.js'
import { ifDefined } from 'lit/directives/if-defined.js'
import DOMPurify from 'dompurify'
import {
  resourceNetwork, type BlueskyModerationUi, type Network, type PreviewCard, type Status, type StatusBluesky, type StatusSource,
} from '@beatzball/caribou-mastodon-client'
import { PURIFY_OPTS, installPurifyHooks } from '@beatzball/caribou-mastodon-client/sanitize-opts'
import { formatRelativeTime } from '@beatzball/caribou-ui-headless'
import { effect } from '@preact/signals-core'
import {
  actAsAccounts, activeClient, activeUser, activeUserKey, cacheStatus, createKeepAlive, deleteOwnStatus, deletedStatusIds, EDIT_FIELDS,
  BLUESKY_SELF_LABELS, BlueskyRedraftGatesUnread, BlueskyRedraftGone, NOTHING_KEPT, deleteOwnStatusOutcome, findRedraftOf, forgetDeletedStatus,
  readBlueskyRedraft, redraftDropsGates, redraftKeepsSomething, redraftLabelsOf, settleBlueskyRedraft, storeBlueskyRedraft,
  type BlueskyRedraftSource, type DraftSlot, type PreparedImage,
  isOwnAccount, mergeStatus, olderEdit, ownerGeneration, loadReaderView, readSource, readerCheckFor, readerFiltered, readerQuote, relationshipCache, relationshipKey, setBlock, setMute,
  type ReaderCheck, statusCache, toggleBookmark, toggleFavourite, toggleReblog,
} from '@beatzball/caribou-state'
import { accountPath, postPath, outsidePermalinkName } from './_profile-path.js'
import { findShell } from './_shell.js'
import { filterVerdict, type FilterContext, type FilterVerdict } from './_status-filter.js'
import {
  BLUESKY_RETRY_EVENT, NO_UNAUTHENTICATED_NOTE, UNREADABLE, asksNoUnauthenticated, blueskyDecisionSettled, coverNote,
  currentBlueskyReader, decisionFits, isFailClosed, surfaceOf, uiOf,
} from './_bluesky-moderation.js'
import { confirmBlock, confirmDialog } from './caribou-confirm-dialog.js'
import { openActAs } from './caribou-act-as-dialog.js'
import { composerReady } from './_composer.js'
import { POLL_EDIT_REFUSED, redraftOf } from './_redraft.js'
import { showStatusHistory } from './caribou-status-history.js'
import { OpenOnTap } from './_open-on-tap.js'
import { avatarShape } from './_network.js'
import { spaClick } from './_spa-link.js'
import { tagPath } from './_tag-path.js'
import { blueskyTagPathOf, hashtagOf, sameUrl } from './_post-links.js'
import { threadTitleName } from './_route-title.js'
import { routeKey, stillOn } from './_bluesky-route.js'
import { choosePost, conversationLink, SHOWN_AUTHOR, SIDE_BAR, type ShownAuthor } from './_conversation.js'
import { mastodonLinkText } from './_shared-styles.js'
import './caribou-icon.js'
import './caribou-icon-button.js'
import './caribou-button.js'
import './caribou-menu.js'
import './caribou-status-media.js'
import './caribou-status-link-card.js'
import './caribou-bluesky-video.js'
import { httpUrl } from './_http-url.js'
import './caribou-status-quote.js'
import './caribou-status-poll.js'

// The same hooks as the server's sanitizer, so the two agree on every string.
// Without a window DOMPurify is a stub with no `addHook`; the server has its
// own instance.
if (typeof window !== 'undefined') installPurifyHooks(DOMPurify)

export type StatusCardVariant = 'timeline' | 'focused' | 'ancestor' | 'descendant'

function absoluteLabel(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(undefined, {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

// Permalink for the timestamp anchor.
//
// The path holds the id of the server that gave this copy, and `origin` the
// id on the author's own server when it is another one (`postPath`; README,
// "Post addresses").
//
// Edge case: a status whose id contains characters that are unsafe in a
// URL path (some non-Mastodon ActivityPub bridges expose ids with `/`,
// `:`, etc.). Encode via `encodeURIComponent` so the URL stays
// well-formed; the route resolver decodes it back.

// The fields the action bar shows. The card re-reads them from the status
// cache after mount, so an action taken anywhere shows here even when the
// parent's `.status` is a copy the cache does not own (the thread store).
interface ActionFields {
  favourited: boolean
  favouritesCount: number
  reblogged: boolean
  reblogsCount: number
  bookmarked: boolean
  repliesCount: number
}

function actionFields(s: Status): ActionFields {
  return {
    favourited: s.favourited === true,
    favouritesCount: s.favouritesCount ?? 0,
    reblogged: s.reblogged === true,
    reblogsCount: s.reblogsCount ?? 0,
    bookmarked: s.bookmarked === true,
    repliesCount: s.repliesCount ?? 0,
  }
}

function sameFields(a: ActionFields, b: ActionFields): boolean {
  return a.favourited === b.favourited && a.favouritesCount === b.favouritesCount
    && a.reblogged === b.reblogged && a.reblogsCount === b.reblogsCount
    && a.bookmarked === b.bookmarked && a.repliesCount === b.repliesCount
}

// 999 → "999", 2140 → "2.1K", 12345 → "12.3K". One fixed locale, so the
// server and the browser write the same text. The description keeps the
// whole number for a screen reader.
const SHORT = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
export function shortCount(n: number): string {
  return n < 1000 ? String(n) : SHORT.format(n)
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

function hostOf(url: string): string {
  try { return new URL(url).host } catch { return '' }
}

// The button hint when Reply or Quote is off on a Bluesky post (spec 9).
// The composer says it in its own words at submit
// (`caribou-compose-dialog.ts`).
const REPLY_OFF_HINT = 'The author limited replies'
const QUOTE_OFF_HINT = 'The author turned off quotes'

// Posts whose content warning the reader opened. Module scope, so a card the
// page cache paints again stays open. Only a click adds to it, so the server
// render and the first client render are both collapsed.
//
// A status id is minted per instance, so the key is the instance the status
// came from plus its id: another instance's post with the same id stays
// collapsed. A keep-alive empties itself when the active account changes.
const openedWarnings = createKeepAlive<boolean>(500)
// Posts hidden by a filter's warning that the reader showed. Same rules.
const shownFiltered = createKeepAlive<boolean>(500)

function sameVerdict(a: FilterVerdict | null | undefined, b: FilterVerdict | null | undefined): boolean {
  if (!a || !b) return a === b
  return a.action === b.action && a.titles.join('\n') === b.titles.join('\n')
}

// A copy with the newest `filtered` the reader's server sent for it,
// whichever copy that came in (`readerFiltered`). Without one, the copy's own.
function withNewestFilters(post: Status): Status {
  const f = readerFiltered(post.id)
  return f ? { ...post, filtered: f as Status['filtered'] } : post
}

// The session an action started under. A step that runs after an await (a
// dialog's answer, Undo) checks it is still the one signed in: account ids
// are minted per server, and the same id on the next account's server is
// someone else.
interface Owner {
  client: NonNullable<typeof activeClient.value>
  userKey: string
  generation: number
}

function currentOwner(): Owner | null {
  const client = activeClient.peek()
  const userKey = activeUserKey.peek()
  return client && userKey ? { client, userKey, generation: ownerGeneration() } : null
}

function stillOwner(o: Owner): boolean {
  return activeUserKey.peek() === o.userKey && ownerGeneration() === o.generation
}

// A card whose list keeps its own copy of the post (a thread,
// notifications) takes the fields an edit changes (`EDIT_FIELDS`) from the
// cached copy once that is newer, so an edit shows everywhere at once.
function newerEdit(cached: Status | undefined, shown: Status): Status | null {
  return cached && olderEdit(shown, cached) ? cached : null
}

function withEdit(post: Status, edit: Status | null): Status {
  if (!edit || edit.id !== post.id) return post
  const out = { ...post } as Record<string, unknown>
  for (const key of EDIT_FIELDS) out[key] = (edit as unknown as Record<string, unknown>)[key]
  return out as unknown as Status
}

const NO_COMPOSER = 'Could not open the composer, so the post was not deleted. Check your connection and try again.'
const REDRAFT_UNKNOWN = 'Could not tell whether the post was deleted. Your redraft is saved and opens the next time you write a new post. '
  + 'Check your profile first, so it is not posted twice.'

function messageOf(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).replace(/\.$/, '')
}

// The canvas re-encode compose uses, loaded only when a redraft needs it.
async function reencode(bytes: Blob): Promise<PreparedImage | null> {
  const { fitImage } = await import('./_image-fit.js')
  const fit = await fitImage(bytes, 2_000_000)
  return fit.ok ? { blob: fit.blob, width: fit.width, height: fit.height } : null
}

// The redraft question: what is lost, and what the read found.
function blueskyRedraftQuestion(post: Status, source: BlueskyRedraftSource): string {
  const out = ['The post is deleted and opens again as a new draft. Its likes, reposts and replies are lost.']
  if ((post.mediaAttachments ?? []).some((m) => m.type === 'video' || m.type === 'gifv')) out.push('The video is not kept.')
  const embed = (source.record.embed as { $type?: unknown } | undefined)?.$type
  if (post.card || post.bluesky?.recordCard || embed === 'app.bsky.embed.external') out.push('The link card is not kept.')
  const menu = BLUESKY_SELF_LABELS.map((l) => l.value)
  if (source.files.size === 0 && redraftLabelsOf(source.record).some((v) => menu.includes(v))) out.push('Its labels are not kept.')
  // #262: a reply has no limits (G1), so a reply's limits are not kept.
  if (redraftDropsGates(source)) out.push('Its reply and quote limits are not kept.')
  const { reply, quote } = source.targets
  if (reply === 'gone') out.push('The post it replies to is gone, so the redraft cannot be posted as a reply.')
  if (reply === 'limited') out.push('The author of the post it replies to limited replies, so the redraft cannot be posted as a reply.')
  if (quote === 'gone') out.push('The post it quotes is gone, so the redraft cannot be posted with the quote.')
  if (quote === 'limited') out.push('The author of the post it quotes turned off quotes, so the redraft cannot be posted with the quote.')
  return out.join(' ')
}

function toast(kind: 'error' | 'info', message: string): void {
  window.dispatchEvent(new CustomEvent('caribou:toast', { detail: { kind, message } }))
}

type Moderated = { verb: 'muted' | 'blocked'; account: Status['account']; owner: Owner }

// One cover over a post (README, "Bluesky views": covers compose). `name`
// is the toggle's accessible name; `canShow` false means no Show at all.
interface Cover {
  labeled: boolean
  note: unknown
  name: string
  canShow: boolean
  shown: boolean
  toggle: () => void
  retry: unknown
}

export function statusPermalink(s: Parameters<typeof postPath>[0], host = ''): string | null {
  return postPath(s, host)
}

@customElement('caribou-status-card')
export class CaribouStatusCard extends LitElement {
  static override styles = [mastodonLinkText, css`
    :host { display: block; }
    :host([hidden]) { display: none; }
    /* Hidden from a signed-in reader until their filters for the post are
       known; see server/lib/reader-veil-head.ts. */
    article { visibility: var(--caribou-reader-veil, visible); }
    /* The post the side bar is about. */
    @media ${unsafeCSS(SIDE_BAR)} { :host([data-chosen]) article { box-shadow: inset -3px 0 var(--accent); } }
    article:focus { outline: none; }
    article:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    article { padding: ${CARD_PAD}; border-bottom: 1px solid var(--border); }
    /* The avatar sits in the gutter beside the body, but it is part of the
       author link in the header, so one link holds avatar, name and acct.
       The link's own box is the name line, which is what a link-hint tool
       labels; the focus ring goes around it and the avatar. */
    .row {
      position: relative; min-height: ${CARD_AVATAR};
      padding-inline-start: calc(${CARD_AVATAR} + var(--space-3));
    }
    .author img {
      position: absolute; inset-inline-start: 0; top: 0;
      border-radius: var(--radius-md); opacity: var(--caribou-picture, 1);
    }
    .author img.round { border-radius: 50%; }
    .body { min-width: 0; }
    header { display: flex; gap: var(--space-2); align-items: baseline; flex-wrap: wrap; }
    .author {
      display: inline-flex; gap: var(--space-2); align-items: baseline; flex-wrap: wrap;
      min-width: 0; max-width: 100%; color: inherit; text-decoration: none; border-radius: var(--radius-sm);
    }
    /* WebKit keeps a long name or handle on one line, wider than a phone,
       unless the flex item may shrink below it (#357). */
    .author strong, .acct { min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
    .author:hover strong { text-decoration: underline; }
    .author:focus-visible,
    .author:focus-visible img { outline: 2px solid var(--accent); outline-offset: 2px; }
    .author strong { color: var(--fg-0); }
    .acct { color: var(--fg-muted); overflow-wrap: anywhere; }
    .status-content { color: var(--fg-0); margin-top: var(--space-2); }
    .status-content,
    .status-content > p,
    .status-content a {
      overflow-wrap: anywhere;
      word-break: break-word;
      min-width: 0;
    }
    /* Mastodon emits author-typed "#AI#Tech" as <a>#AI</a><a>#Tech</a> with no
       whitespace between them. Push the second link a quarter em to its
       inline-start side; the gap sits outside the link's content area, so the
       underline ends cleanly with each link instead of bridging an injected
       space. */
    .status-content a + a {
      margin-inline-start: 0.25em;
    }
    /* Focused post emphasis: bigger body type only. The accent border was
       visually load-bearing in the wrong direction — readers mistook the
       blue 1px outline for an "older posts" affordance. Ancestor spacing
       and descendant indentation differentiate the focused row. */
    article[data-variant="focused"] .status-content { font-size: 1.1rem; }
    article[data-variant="ancestor"] { padding-block-end: var(--space-5); }
    article[data-variant="descendant"] { margin-inline-start: var(--space-4); }
    /* A post above a Bluesky Home reply (#275): no rule below it, and a
       line from its avatar down to the next post's avatar. */
    :host([joined]) article { position: relative; border-bottom: none; }
    :host([joined]) article::before {
      content: ''; position: absolute; inline-size: 2px;
      inset-inline-start: ${THREAD_LINE_X};
      inset-block: calc(${CARD_PAD} + ${CARD_AVATAR} + var(--space-1)) ${THREAD_LINE_REACH};
      background: var(--border);
    }
    time { color: var(--fg-muted); font-size: 0.875rem; }
    .permalink {
      color: inherit; text-decoration: none;
    }
    .permalink:hover time { text-decoration: underline; }
    /* Wraps only as a last resort: at the largest text size a 1024px
       window leaves the timeline too narrow for one row. */
    .actions {
      display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-4); margin-top: var(--space-3);
      margin-inline-start: calc(-1 * var(--space-2));
    }
    .actions caribou-icon-button { font-size: 0.875rem; }
    /* Repeat is all lines: a pressed boost changes colour, not fill. */
    .actions .boost {
      --caribou-icon-button-pressed-fg: var(--success);
      --caribou-icon-fill: none;
    }
    .warning { margin-top: var(--space-2); }
    .redraft-status { margin: 0; align-self: center; font-size: 0.875rem; }
    /* Mastodon's "RE: <link>" fallback for older apps; the quote shows it. */
    .status-body:has(caribou-status-quote) .quote-inline { display: none; }
    .spoiler {
      margin: 0; color: var(--fg-0); white-space: pre-wrap; overflow-wrap: anywhere;
    }
    .cw-toggle, .notice button, .media-toggle {
      margin-top: var(--space-2); padding: var(--space-1) var(--space-3);
      font: inherit; font-size: 0.875rem; font-weight: 600; cursor: pointer;
      color: var(--fg-0); background: var(--bg-2);
      border: 1px solid var(--border); border-radius: var(--radius-sm);
    }
    .notice button { margin-top: 0; }
    .cw-toggle:hover, .notice button:hover, .media-toggle:hover { background: var(--bg-1); }
    .cw-toggle:focus-visible, .notice button:focus-visible, .media-toggle:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .edited {
      color: var(--fg-muted); font: inherit; font-size: 0.875rem;
      background: none; border: 0; padding: 0;
    }
    /* A word in the meta line, not a boxed button. The control keeps its
       44px height on a coarse pointer. */
    caribou-button.edited { --caribou-button-size: 0; }
    caribou-button.edited::part(button) {
      padding: 0; border: 0; border-radius: var(--radius-sm);
      color: inherit; background: none;
      text-decoration: underline dotted;
    }
    caribou-button.edited:hover::part(button) { color: var(--fg-1); background: none; }
    caribou-button.edited::part(button):focus-visible { outline-offset: 2px; }
    @media (pointer: coarse) {
      caribou-button.edited { --caribou-button-size: 44px; }
      caribou-button.edited::part(button) { padding-inline: var(--space-2); }
    }
    .actions caribou-menu.more, .actions .more-space { margin-inline-start: auto; }
    /* The menu comes after mount. Until then its place is held at the size
       of its trigger, so no button moves when it arrives (#358). */
    .more-space {
      inline-size: max(44px, calc(1.25rem + 2 * var(--space-2)));
      block-size: max(44px, calc(1.25rem + 2 * var(--space-2)));
    }
    /* A Bluesky bar has six controls (it has Quote). On a small phone six
       44 px targets do not fit beside the avatar: the bar starts under the
       avatar, the space between controls shrinks, and big counts are short
       (2.1K). At 360 px and up a busy post fits on one row; at 320 px its
       bar can take a second row. Mastodon uses the same wrapping layout
       so its More control and large counts stay inside a 320 px viewport. */
    @media (max-width: 480px) {
      .actions {
        gap: 0; justify-content: space-between;
        margin-inline-start: calc(-1 * (${CARD_AVATAR} + var(--space-3)));
        /* The last resort, if the counts are still too wide: a second row,
           never a page that scrolls sideways. */
        flex-wrap: wrap;
      }
      .actions caribou-menu.more, .actions .more-space { margin-inline-start: 0; }
      /* Less side padding: a count still has room, the target stays 44 px.
         2px, not 4px: at the default text size (17px) a busy Bluesky bar
         is then one row at 360 px. */
      .actions caribou-icon-button::part(button) { padding-inline: 2px; }
    }
    .actions caribou-menu.more::part(trigger) { color: var(--fg-muted); }
    @media (pointer: fine) {
      .actions caribou-menu.more::part(trigger) { min-inline-size: 2.25rem; min-block-size: 2.25rem; }
      .more-space {
        inline-size: max(2.25rem, calc(1.25rem + 2 * var(--space-2)));
        block-size: max(2.25rem, calc(1.25rem + 2 * var(--space-2)));
      }
    }
    .menu-item {
      display: block; inline-size: 100%; padding: var(--space-2) var(--space-3);
      font: inherit; text-align: start; color: var(--fg-1); background: none;
      border: 0; border-radius: var(--radius-sm); cursor: pointer;
    }
    .menu-item:hover { background: var(--bg-1); }
    .menu-item:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
    .menu-item.danger { color: var(--danger); }
    .vh {
      position: absolute; width: 1px; height: 1px; overflow: hidden;
      clip-path: inset(50%); white-space: nowrap;
    }
    .notice {
      display: flex; gap: var(--space-3); align-items: center; flex-wrap: wrap;
      color: var(--fg-muted);
    }
    .notice p { margin: 0; flex: 1; overflow-wrap: anywhere; }
    .notice strong { color: var(--fg-0); }
    .filtered-post:not([hidden]) { margin-top: var(--space-3); }
    .cover { display: contents; }
    /* A Bluesky avatar label: the picture stays, blurred past knowing. */
    .author img.blurred { filter: blur(8px); }
    .media-label .media-toggle { margin-top: 0; }
    .media-label {
      display: flex; gap: var(--space-2); align-items: center; flex-wrap: wrap;
      margin: var(--space-2) 0 0; color: var(--fg-muted); font-size: 0.875rem;
    }
    .boost-attribution {
      display: flex; gap: var(--space-2); align-items: center;
      padding: 0 0 var(--space-2) var(--space-2);
      color: var(--fg-muted); font-size: 0.875rem;
    }
    .boost-attribution span { min-width: 0; overflow-wrap: anywhere; }
    .boost-attribution a { color: inherit; text-decoration: none; }
    .boost-attribution a:hover { text-decoration: underline; }
    .boost-attribution a:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  `]

  @property({ attribute: false }) status: Status | null = null
  @property({ reflect: true }) variant: StatusCardVariant = 'timeline'
  // The instance the status came from. Optional: without it the card reads
  // the instance off the enclosing `<caribou-app-shell>` after mount.
  @property() instance = ''
  // Where the card is shown, for the reader's server filters: home,
  // notifications, public, thread or account. Empty never filters
  // (bookmarks). In every context but account, a post by an account the
  // reader mutes or blocks is hidden too.
  @property({ attribute: 'filter-context' }) filterContext: FilterContext | '' = ''
  // Drawn above a Bluesky Home reply, joined to it (#275). Style only.
  @property({ type: Boolean, reflect: true }) joined = false
  /** A pinned post at the top of its author's profile: the card says "Pinned". */
  @property({ type: Boolean, reflect: true }) pinned = false

  // Both start false, so the server and the first client render show the
  // signed-out bar. `bindActions` sets them after mount.
  @state() private canAct = false
  // Another account on the post's network is signed in: More offers "Act
  // as another account" (README, "Act as another account (#197)").
  @state() private actAsShown = false
  // The network the reader must sign in with to act here, when the active
  // account is on another one (spec section 11). Null otherwise.
  @state() private actNetwork: Network | null = null
  @state() private ownPost = false
  // The post is the active account's own, by account id (never by handle):
  // its menu offers Edit and Delete instead of Mute and Block.
  @state() private mine = false
  // What a running Bluesky redraft is doing, for the status line (#190).
  @state() private redraftNote: string | null = null
  private redrafting = false
  // The active account's network can edit posts (`capabilities.edit`):
  // Edit and the edit history are shown only then. False on the server.
  @state() private canEdit = false
  // A newer edit of the post than `status` carries, from the cache.
  @state() private liveEdit: Status | null = null
  // The reader deleted this post (or the post this boosts).
  @state() private deleted = false
  // The quote the post's record says (`readerQuote`), for a reader on the
  // same server: the reader's copy says whether they may see the quoted
  // post (muted, blocked, revoked …), whichever copy brought it, and a list
  // that keeps its own copy (a thread) never gets it. Undefined until
  // mount, and while no copy of the post said.
  @state() private liveQuote: Status['quote'] | undefined = undefined
  @state() private liveFields: ActionFields | null = null
  // The filter verdict from the newest copy; undefined until mount, when
  // render() reads `status` itself, as the server did.
  @state() private liveVerdict: FilterVerdict | null | undefined = undefined
  // The reader showed this post past its filter warning.
  @state() private filterShown = false
  // The reader's relationship with the author, for the menu's labels.
  @state() private authorRel: { muting: boolean; blocking: boolean } = { muting: false, blocking: false }
  // The author or the booster is muted or blocked, in a context that hides it.
  @state() private relHidden = false
  // Who is muted or blocked, for the note on a thread's main post, which is
  // never removed.
  @state() private relWhy: { verb: 'muted' | 'blocked'; acct: string } | null = null
  // The reader muted or blocked the author from this card's menu. The card
  // then shows that, with Undo, where the post was, so focus has a place.
  @state() private moderated: Moderated | null = null
  // Where the reader's-filters check for this post stands (`loadReaderView`):
  // pending, failed, or undefined when settled or not asked.
  @state() private readerCheck: ReaderCheck | undefined = undefined
  // The reader chose Show on a post not checked yet. Kept apart from
  // `filterShown`: a warning that arrives later must still warn.
  @state() private uncheckedShown = false
  // A Retry of a failed check is out.
  @state() private retrying = false
  // A Bluesky post's `bluesky` field, from the newest copy (the status cache
  // first, so a refetch after Retry shows): its decision and whose it is.
  // Undefined until mount: render() then reads `status` itself, as the
  // server did.
  @state() private liveBluesky: StatusBluesky | null | undefined = undefined
  // The reader a Bluesky decision must be made for (`currentBlueskyReader`).
  // Null until mount, as on the server, which knows no reader.
  @state() private blueskyReaderKey: string | null = null
  // The reader veil for a Bluesky post (`blueskyVeilSettled`). True until
  // mount, as on the server.
  @state() private blueskySettled = true
  // The reader chose Show on a post covered by a label.
  @state() private labelShown = false
  // The reader chose Show on the link and record cards' images.
  @state() private mediaShown = false
  // A Retry of a Bluesky post's moderation is out.
  @state() private moderationRetrying = false
  // Set by render(): the cover shown is the unchecked one.
  private coverIsUnchecked = false
  // Set by render(), read by updated(): the post itself is on screen.
  private renderedPost = false
  /** Whose post is on screen: null while the card is hidden, covered or waits for a check. */
  shownAuthor: ShownAuthor | null = null
  private renderedAuthor: ShownAuthor | null = null
  // Set by render(), read by updated(): the host is hidden.
  private hiddenNow = false

  private disposeActions: (() => void) | null = null
  private shellObserver: MutationObserver | null = null

  // The server prints an absolute timestamp so its HTML does not depend on
  // the clock. The first client render repeats it; after that the card
  // switches to the relative form.
  @state() private relativeTime = false

  // The shell's instance, read after mount. The server cannot walk up to the
  // shell, so the first render takes the host from the account URL like the
  // server did, and the next render uses this.
  @state() private shellInstance = ''

  // The reader opened this post's content warning.
  @state() private warningOpen = false

  // True when the shadow root came from the server (declarative shadow DOM)
  // and the first render hydrates it instead of creating it.
  private adoptedServerRender = false

  // False on the server and in the first client render, so the two match.
  // Copy link and Share need JavaScript, so the server prints neither.
  @state() private mounted = false

  private retryUrl = ''
  private retries = 0
  private retryTimer: ReturnType<typeof setTimeout> | undefined

  protected override createRenderRoot() {
    this.adoptedServerRender = this.shadowRoot !== null
    return super.createRenderRoot()
  }

  protected override firstUpdated() {
    this.relativeTime = true
    this.mounted = true
    this.bindActions()
  }

  override connectedCallback() {
    super.connectedCallback()
    // Re-attach after a move in the DOM; the first bind is in firstUpdated.
    if (this.hasUpdated && !this.disposeActions) this.bindActions()
  }

  override disconnectedCallback() {
    clearTimeout(this.retryTimer)
    this.tap.unwatch()
    this.unbindActions()
    super.disconnectedCallback()
    // Not for a card that only moved in its list.
    queueMicrotask(() => { if (!this.isConnected) this.dispatchEvent(new Event(SHOWN_AUTHOR)) })
  }

  private unbindActions() {
    this.disposeActions?.()
    this.disposeActions = null
    this.shellObserver?.disconnect()
    this.shellObserver = null
  }

  private bindActions() {
    this.shellInstance = findShell(this)?.getAttribute('instance') ?? ''
    // The shell's `instance` is an attribute, not a signal; watch it so a
    // change re-decides whether this card can act.
    if (!this.instance) {
      const shell = findShell(this)
      if (shell) {
        this.shellObserver = new MutationObserver(() => this.rebindActions())
        this.shellObserver.observe(shell, { attributes: true, attributeFilter: ['instance'] })
      }
    }
    this.disposeActions = effect(() => {
      const client = activeClient.value
      const user = activeUser.value
      const s = this.status
      const post = s?.reblog ?? s
      // Only a client on the post's own network acts on it; a Mastodon post
      // also needs the reader's server (section 11). A Bluesky post has no
      // server: an AT URI is the same for every account.
      const network = post ? resourceNetwork(post) : 'mastodon'
      const sameNetwork = client !== null && client.capabilities.network === network
      this.canAct = sameNetwork && (network === 'bluesky' || this.sameInstance(user?.server))
      const actNetwork = client !== null && !sameNetwork ? network : null
      if (actNetwork !== this.actNetwork) this.actNetwork = actNetwork
      const actAsShown = !!post && actAsAccounts(post).length > 0
      if (actAsShown !== this.actAsShown) this.actAsShown = actAsShown
      this.ownPost = this.canAct && post !== null && post !== undefined && user !== null && isOwnAccount(user, post.account)
      const mine = this.canAct && !!post && !!user?.account && user.account.id === post.account.id
      if (mine !== this.mine) this.mine = mine
      const canEdit = this.canAct && client !== null && client.capabilities.edit
      if (canEdit !== this.canEdit) this.canEdit = canEdit
      // The status cache holds the posts of the reader's server, by id. A post
      // from another one must not take what it says about some other post.
      const ours = network === 'bluesky' || this.sameInstance(user?.server)
      const cache = statusCache.value
      const cached = post && ours ? cache.get(post.id) ?? (s?.reblog ? cache.get(s.id)?.reblog : undefined) : undefined
      const next = cached ? actionFields(cached) : null
      // A Bluesky post: its moderation and its veil, from the newest copy.
      const bluesky = post?.bluesky ? (cached?.bluesky ?? post.bluesky) : null
      if (bluesky !== this.liveBluesky) this.liveBluesky = bluesky
      const reader = currentBlueskyReader(client)
      if (reader !== this.blueskyReaderKey) this.blueskyReaderKey = reader
      const settled = blueskyDecisionSettled(bluesky, client)
      if (settled !== this.blueskySettled) this.blueskySettled = settled
      const prev = this.liveFields
      if (next === null ? prev !== null : prev === null || !sameFields(prev, next)) this.liveFields = next
      const edit = post && this.canAct ? newerEdit(cached ?? undefined, post) : null
      if (edit !== this.liveEdit) this.liveEdit = edit
      const quote = this.canAct && post ? readerQuote(post.id) : undefined
      if (quote !== this.liveQuote) this.liveQuote = quote
      const gone = deletedStatusIds.value
      const deleted = this.canAct && !!s && (gone.has(s.id) || (!!post && gone.has(post.id)))
      if (deleted !== this.deleted) this.deleted = deleted

      // The reader's own posts are never filtered.
      // The boost and the post it boosts each by their newest `filtered`,
      // whichever copy brought it: the post alone or inside a boost.
      const source = !s || !ours ? s
        : s.reblog ? { ...withNewestFilters(s), reblog: withNewestFilters(s.reblog) } : withNewestFilters(s)
      const verdict = source && !this.ownPost ? filterVerdict(source, this.filterContext || null) : null
      if (!sameVerdict(verdict, this.liveVerdict)) this.liveVerdict = verdict

      // Relationship ids are the reader's server's, so only a card that can
      // act (same instance) may look them up.
      const rels = relationshipCache.value
      const relOf = (id: string) => this.canAct && user ? rels.get(relationshipKey(user.userKey, id)) : undefined
      const author = post ? relOf(post.account.id) : undefined
      const booster = s?.reblog ? relOf(s.account.id) : undefined
      const muting = author?.muting === true
      const blocking = author?.blocking === true
      if (muting !== this.authorRel.muting || blocking !== this.authorRel.blocking) {
        this.authorRel = { muting, blocking }
      }
      type Verb = 'muted' | 'blocked'
      const boosterMuted: Verb | null = booster?.blocking === true ? 'blocked' : booster?.muting === true ? 'muted' : null
      const authorMuted: Verb | null = blocking ? 'blocked' : muting ? 'muted' : null
      const why = authorMuted ? { verb: authorMuted, acct: post!.account.acct }
        : boosterMuted ? { verb: boosterMuted, acct: s!.account.acct } : null
      if (why?.verb !== this.relWhy?.verb || why?.acct !== this.relWhy?.acct) this.relWhy = why
      const hides = this.filterContext !== '' && this.filterContext !== 'account'
      const relHidden = hides && [author, booster].some((r) => r?.muting === true || r?.blocking === true)
      if (relHidden !== this.relHidden) this.relHidden = relHidden
      const check = s && this.canAct && user ? readerCheckFor(user.userKey, s.id) : undefined
      if (check !== this.readerCheck) this.readerCheck = check
      // "You muted …" belongs to the account that did it.
      if (this.moderated && !stillOwner(this.moderated.owner)) this.moderated = null
    })
  }

  // Hosts are case-insensitive; `server` is a bare host, like `instance`.
  // No known instance means the page did not say, as in caribou-profile.
  private sameInstance(server: string | undefined): boolean {
    const instance = this.instance || (findShell(this)?.getAttribute('instance') ?? '')
    if (!instance) return true
    return server !== undefined && server.toLowerCase() === instance.toLowerCase()
  }

  private rebindActions() {
    this.unbindActions()
    this.bindActions()
  }

  protected override willUpdate(changed: Map<PropertyKey, unknown>) {
    // The effect only re-runs on a signal change. A new `.status` must not
    // show the old post's cached fields for a render, and a new `instance`
    // decides again whether the buttons act.
    if ((changed.has('status') || changed.has('instance') || changed.has('filterContext')) && this.disposeActions) {
      this.rebindActions()
    }
    // The server and a hydrating render are collapsed; the server has no
    // DOM to find the shell in, and keep-alives are client only.
    if (changed.has('status')) {
      const hydrating = this.adoptedServerRender && !this.hasUpdated
      const key = typeof window === 'undefined' || hydrating ? null : this.warningKey()
      this.warningOpen = key !== null && openedWarnings.get(key) === true
      this.filterShown = key !== null && shownFiltered.get(key) === true
      this.uncheckedShown = false
      this.labelShown = false
      this.mediaShown = false
      this.moderated = null
    }
  }

  protected override updated() {
    this.toggleAttribute('hidden', this.hiddenNow)
    // The head script hides every card's post from a signed-in reader until
    // the card says (`server/lib/reader-veil-head.ts`). The card lifts that
    // unless what it rendered is a post still waiting for its check: the
    // render that hydrates the server's markup, before the card has drawn
    // its cover.
    const veiled = this.renderedPost && (this.unchecked() || !this.blueskySettled)
    this.style.setProperty('--caribou-reader-veil', veiled ? 'hidden' : 'visible')
    // The thread's list of people follows what the cards show.
    const author = veiled ? null : this.renderedAuthor
    const before = this.shownAuthor
    if (author?.account === before?.account && author?.blurred === before?.blurred) return
    this.shownAuthor = author
    this.dispatchEvent(new Event(SHOWN_AUTHOR, { bubbles: true }))
  }

  // The instance the shown post came from, the same order `profileHref`
  // uses, then its id. The shell
  // is read here directly: on the first render `shellInstance` is not set.
  private warningKey(): string | null {
    const post = this.status?.reblog ?? this.status
    if (!post) return null
    const instance = this.instance || (findShell(this)?.getAttribute('instance') ?? '') || hostOf(post.account.url ?? '')
    return `${instance.toLowerCase()} ${post.id}`
  }

  // The button stays where it is and only its text changes, so focus stays
  // on it.
  private onToggleWarning = () => {
    const key = this.warningKey()
    this.warningOpen = !this.warningOpen
    if (key !== null) openedWarnings.set(key, this.warningOpen)
  }

  private onToggleFiltered = () => {
    if (this.coverIsUnchecked) {
      this.uncheckedShown = !this.uncheckedShown
      return
    }
    const key = this.warningKey()
    this.filterShown = !this.filterShown
    if (key !== null) shownFiltered.set(key, this.filterShown)
  }

  private onToggleLabel = () => { this.labelShown = !this.labelShown }
  private onToggleMedia = () => { this.mediaShown = !this.mediaShown }

  // A Bluesky post covered because Caribou could not judge it (a labeler's
  // definitions did not load, or the reader's check is not settled). The
  // session glue hears the event and loads the definitions again; the card
  // asks for the reader's copy of the post, which lands in the status cache.
  private onRetryModeration = async () => {
    const post = this.status?.reblog ?? this.status
    if (!post || this.moderationRetrying) return
    window.dispatchEvent(new CustomEvent(BLUESKY_RETRY_EVENT, { detail: { id: post.id } }))
    const owner = currentOwner()
    if (!owner || owner.client.capabilities.network !== 'bluesky') return
    const hadFocus = this.shadowRoot?.activeElement?.matches('caribou-button.retry') === true
    this.moderationRetrying = true
    try {
      const source = readSource(owner.client.userKey)
      const fresh = await owner.client.fetchStatus(post.id)
      if (stillOwner(owner)) cacheStatus(fresh, source)
    } catch {
      // Still covered, with Retry.
    } finally {
      this.moderationRetrying = false
    }
    // It worked: the Retry is gone, so focus goes to the post it revealed,
    // as after the filter check's Retry.
    await this.updateComplete
    if (!hadFocus || !this.renderedPost) return
    const article = this.renderRoot.querySelector('article')
    article?.setAttribute('tabindex', '-1')
    article?.focus()
  }

  // One rule for a post the server rendered without the reader's token: it
  // stays covered until the reader's check for it has settled, or the
  // reader asks to see it. That holds while the check is out, after it
  // failed, for a post the server left out, and during a Retry.
  private unchecked(): boolean {
    return (this.readerCheck === 'pending' || this.readerCheck === 'failed') && !this.uncheckedShown
  }

  // Asks again for the reader's copy of a post whose check failed. The note
  // stays, with a busy Retry, so focus stays on it; when the check settles
  // the post shows and focus goes to it.
  private onRetryCheck = async () => {
    const s = this.status
    const owner = currentOwner()
    if (!s || !owner || this.retrying) return
    this.retrying = true
    try {
      await loadReaderView([s], owner.client)
    } finally {
      this.retrying = false
    }
    if (this.readerCheck !== undefined) return
    await this.updateComplete
    const article = this.renderRoot.querySelector('article')
    article?.setAttribute('tabindex', '-1')
    article?.focus()
  }

  private async focusIn(selector: string) {
    await this.updateComplete
    this.renderRoot.querySelector<HTMLElement>(selector)?.focus()
  }

  // Shows "You muted …" with Undo in the post's place at once, then asks
  // the server. A failure brings the post back (the state layer says why).
  private async moderate(verb: Moderated['verb'], owner: Owner, write: () => Promise<boolean>) {
    const post = this.status?.reblog ?? this.status
    if (!post) return
    const mine: Moderated = { verb, account: post.account, owner }
    this.moderated = mine
    void this.focusIn('caribou-button.undo')
    // Another account is signed in now: the notice is gone, and focus is
    // the new page's.
    if (await write() || this.moderated !== mine || !stillOwner(owner)) return
    this.moderated = null
    void this.focusIn('caribou-menu.more')
  }

  private onMute = () => {
    const account = (this.status?.reblog ?? this.status)?.account
    const owner = currentOwner()
    if (!this.canAct || !account || !owner) return
    const opts = { clientSource: () => owner.client }
    if (this.authorRel.muting) void setMute(account, false, opts)
    else void this.moderate('muted', owner, () => setMute(account, true, opts))
  }

  private onBlock = async () => {
    const account = (this.status?.reblog ?? this.status)?.account
    const owner = currentOwner()
    if (!this.canAct || !account || !owner) return
    const opts = { clientSource: () => owner.client }
    if (this.authorRel.blocking) {
      void setBlock(account, false, opts)
      return
    }
    const ok = await confirmBlock(account.acct, resourceNetwork(account))
    // The account changed while the question was open: this id is not the
    // new account's to block.
    if (ok && stillOwner(owner)) void this.moderate('blocked', owner, () => setBlock(account, true, opts))
  }

  // The dialog loads on first use: a report is rare.
  private onReport = async () => {
    const post = this.shownPost()
    const owner = currentOwner()
    if (!this.canAct || !post || !owner) return
    const { openReport } = await import('./caribou-report-dialog.js')
    if (!stillOwner(owner)) return
    await openReport({ account: post.account, status: post })
    if (this.isConnected) void this.focusIn('caribou-menu.more')
  }

  // Undo runs after the mute or block in the queue, even while that is
  // still on its way, so the account ends as the reader chose.
  private onUndoModerate = () => {
    const m = this.moderated
    if (!m) return
    this.moderated = null
    if (stillOwner(m.owner)) {
      const opts = { clientSource: () => m.owner.client }
      void (m.verb === 'muted' ? setMute(m.account, false, opts) : setBlock(m.account, false, opts))
    }
    void this.focusIn('caribou-menu.more')
  }

  // The post as shown: with a newer edit from the cache over `status`.
  private shownPost(): Status | null {
    const post = this.status?.reblog ?? this.status
    return post ? withEdit(post, this.liveEdit) : null
  }

  // Edit opens the compose dialog with the post's source text (as the
  // author typed it, not the server's HTML) and the post as the server has
  // it now: the edit sends its media back, and the card's copy may be older.
  // A post with a poll is refused: an edit without the poll removes it on
  // Mastodon, and one with it starts the poll again.
  private onEdit = async () => {
    const post = this.shownPost()
    const owner = currentOwner()
    if (!this.mine || !this.canEdit || !post || !owner) return
    if (post.poll) {
      toast('error', POLL_EDIT_REFUSED)
      return
    }
    let current: Status
    let source: StatusSource
    // The reader's copy: its source is taken before the request.
    const read = readSource(owner.client.userKey)
    try {
      current = await owner.client.fetchStatus(post.id)
      if (!stillOwner(owner)) return
      if (current.poll) {
        toast('error', POLL_EDIT_REFUSED)
        return
      }
      source = await owner.client.fetchStatusSource(post.id)
    } catch {
      if (stillOwner(owner)) toast('error', 'Could not open this post for editing. Try again.')
      return
    }
    if (!stillOwner(owner)) return
    const status = mergeStatus(current, read)
    window.dispatchEvent(new CustomEvent('caribou:compose', { detail: { edit: { status, source } } }))
  }

  // True while focus is in this card (its own tree or its shadow tree).
  private hasFocus(): boolean {
    for (let a: Element | null = document.activeElement; a; a = a.shadowRoot?.activeElement ?? null) {
      if (a === this || this.contains(a) || this.renderRoot.contains(a)) return true
    }
    return false
  }

  /** Focuses the post itself, for a keyboard reader whose place just went. */
  async focusPost() {
    await this.updateComplete
    const article = this.renderRoot.querySelector('article')
    article?.setAttribute('tabindex', '-1')
    article?.focus()
  }

  // The card a keyboard reader goes to when this one leaves the list: the
  // next card in reading order, else the one before. A row can hold
  // several cards (a Bluesky Home slice, #275), so this walks cards, not
  // rows: within a row and across rows. A hidden card is skipped, and so is
  // every card in a row whose own post is hidden (the row is not shown).
  // The row's own post (the `<li>`'s card, or a slice's last) takes its whole row
  // with it when it goes, so its neighbour is never in its own row; a
  // context card's row stays, so its neighbour may be.
  private neighbour(): CaribouStatusCard | null {
    const row = this.closest('li')
    const list = row?.parentElement
    if (!row || !list) return null
    // A row's own post: its card, or a Home slice's last card.
    const cardIn = (el: Element | undefined) =>
      Array.from(el?.children ?? []).find((c): c is CaribouStatusCard => c instanceof CaribouStatusCard) ?? null
    const own = (li: HTMLLIElement | null) =>
      li ? cardIn(li) ?? cardIn(Array.from(li.children).find((c) => c.hasAttribute('data-slice'))) : null
    const goesWithMe = own(row) === this ? row : null
    const rowHidden = (li: HTMLLIElement | null) => own(li)?.hidden === true
    const cards = Array.from(list.querySelectorAll('caribou-status-card'))
      .filter((c): c is CaribouStatusCard => c instanceof CaribouStatusCard
        && (c === this || (!c.hidden && c.closest('li') !== goesWithMe && !rowHidden(c.closest('li')))))
    const at = cards.indexOf(this)
    return cards[at + 1] ?? cards[at - 1] ?? null
  }

  // The post leaves at once; focus goes to its neighbour. A failure brings
  // it back, and focus to its menu.
  private async deleteAndMoveFocus(owner: Owner, post: Status): Promise<Status | null> {
    const next = this.neighbour()
    const deleting = deleteOwnStatus(owner.client, post)
    if (next) void next.focusPost()
    const gone = await deleting
    if (!gone && stillOwner(owner)) void this.focusIn('caribou-menu.more')
    return gone
  }

  private onDelete = async () => {
    const post = this.shownPost()
    const owner = currentOwner()
    if (!this.mine || !post || !owner) return
    const ok = await confirmDialog({
      title: 'Delete this post?',
      message: 'The post goes from your server and from everyone who can still reach it. You cannot undo this.',
      confirmLabel: 'Delete',
    })
    if (!ok || !stillOwner(owner)) return
    if (await this.deleteAndMoveFocus(owner, post)) toast('info', 'Post deleted')
  }

  // Deletes the post, then opens a new one with what it had. Boosts,
  // favourites and replies stay with the deleted post.
  private onRedraft = async () => {
    const post = this.shownPost()
    const owner = currentOwner()
    if (!this.mine || !post || !owner) return
    if (post.bluesky) return this.redraftBluesky(owner, post)
    const ok = await confirmDialog({
      title: 'Delete and redraft this post?',
      message: 'The post is deleted and opens again as a new draft. Its boosts, favourites and replies are lost.'
        + (post.poll ? ' The poll is not kept.' : ''),
      confirmLabel: 'Delete & redraft',
    })
    if (!ok || !stillOwner(owner)) return
    // Before the delete: the dialog is what keeps the deleted post's text.
    if (!(await composerReady())) {
      toast('error', NO_COMPOSER)
      return
    }
    if (!stillOwner(owner)) return
    const gone = await this.deleteAndMoveFocus(owner, post)
    if (!gone || !stillOwner(owner)) return
    const draft = redraftOf(gone, post)
    // The post it replied to, when this page has it, so the dialog shows it.
    const inReplyTo = draft.inReplyToId ? statusCache.peek().get(draft.inReplyToId) : undefined
    window.dispatchEvent(new CustomEvent('caribou:compose', {
      detail: { redraft: draft, ...(inReplyTo ? { inReplyTo } : {}) },
    }))
  }

  // Bluesky has no edit (#190; app README, "Bluesky delete and redraft").
  // The rule: nothing can be lost after the delete. Read, ask, then build,
  // upload and store the draft; only then delete, then open it. One flow at
  // a time: a second click while one runs does nothing.
  private async redraftBluesky(owner: Owner, post: Status): Promise<void> {
    if (this.redrafting) return
    this.redrafting = true
    try {
      await this.runBlueskyRedraft(owner, post)
    } finally {
      this.redrafting = false
      this.redraftNote = null
    }
  }

  private async runBlueskyRedraft(owner: Owner, post: Status): Promise<void> {
    // The dialog says at once whether it opened (`detail.opened`), so its
    // code must be here first.
    if (!(await composerReady())) {
      toast('error', NO_COMPOSER)
      return
    }
    if (!stillOwner(owner)) return
    // A redraft of this post is stored already (a delete in doubt): it wins,
    // as it may hold the reader's edits. It opens; nothing is read or deleted.
    const kept = findRedraftOf(owner.client.userKey, post.bluesky?.uri ?? post.id)
    if (kept) {
      const detail: { blueskyRedraft: { userKey: string; slot: DraftSlot }; opened?: boolean } = {
        blueskyRedraft: { userKey: owner.client.userKey, slot: kept },
      }
      window.dispatchEvent(new CustomEvent('caribou:compose', { detail }))
      toast('info', detail.opened
        ? 'You already have a redraft of this post, so it opens. The post was not deleted. If it is still up, use Delete.'
        : 'You already have a redraft of this post. It opens the next time you write a new post. The post was not deleted. If it is still up, use Delete.')
      return
    }
    this.redraftNote = 'Reading the post…'
    let source: BlueskyRedraftSource | null
    try {
      source = await readBlueskyRedraft(owner.client, post)
    } catch (err) {
      if (!stillOwner(owner)) return
      // Deleted already (here after a delete in doubt, or on another device).
      if (err instanceof BlueskyRedraftGone) {
        // The card leaves, as after Delete: focus goes on when it was here.
        const next = this.neighbour()
        const moveFocus = this.hasFocus()
        forgetDeletedStatus(post)
        if (next && moveFocus) void next.focusPost()
        toast('info', err.message)
        return
      }
      toast('error', err instanceof BlueskyRedraftGatesUnread ? err.message : 'Could not read this post, so it was not deleted.')
      return
    }
    if (!source || !stillOwner(owner)) return
    this.redraftNote = null
    // Nothing would be kept: no delete is offered (D3).
    if (!redraftKeepsSomething(source)) {
      toast('info', NOTHING_KEPT)
      return
    }
    const ok = await confirmDialog({
      title: 'Delete and redraft this post?',
      message: blueskyRedraftQuestion(post, source),
      confirmLabel: 'Delete & redraft',
    })
    if (!ok || !stillOwner(owner)) return
    this.redraftNote = 'Getting the draft ready…'
    let stored: Awaited<ReturnType<typeof storeBlueskyRedraft>>
    try {
      stored = await storeBlueskyRedraft(owner.client, source, { prepareImage: reencode })
    } catch (err) {
      if (stillOwner(owner)) toast('error', `Could not get the redraft ready, so the post was not deleted: ${messageOf(err)}`)
      return
    }
    // Null after an account switch: the store checks the account last, and
    // removes what it stored.
    if (!stored) return
    this.redraftNote = 'Deleting the post…'
    const next = this.neighbour()
    // Seconds may have passed since the confirm: focus moves only when the
    // reader is still here.
    const moveFocus = this.hasFocus()
    const deleting = deleteOwnStatusOutcome(owner.client, post, { messages: { unknown: REDRAFT_UNKNOWN } })
    if (next && moveFocus) void next.focusPost()
    const out = await deleting
    // The staged draft follows the outcome: failed → removed; deleted or
    // unknown → moved where a new post finds it (the toast says so).
    const slot = await settleBlueskyRedraft(stored, out.kind)
    if (out.kind !== 'deleted') {
      if (!out.stale && moveFocus) void this.focusIn('caribou-menu.more')
      return
    }
    // Deleted after a switch: the draft waits for that account's next new post.
    if (out.stale || !stillOwner(owner) || !slot) return
    const detail: { blueskyRedraft: { userKey: string; slot: DraftSlot }; opened?: boolean } = {
      blueskyRedraft: { userKey: stored.userKey, slot },
    }
    window.dispatchEvent(new CustomEvent('caribou:compose', { detail }))
    if (!detail.opened) toast('info', 'Your redraft is saved. It opens the next time you write a new post.')
  }

  private onHistory = () => {
    const post = this.status?.reblog ?? this.status
    const owner = currentOwner()
    if (!this.canEdit || !post || !owner) return
    void showStatusHistory(owner.client, post.id)
  }

  // A Bluesky post's own limits, from its newest copy: why Reply or Quote
  // is off, or '' when it is not. A Mastodon post has none.
  private limits(post: Status): { reply: string; quote: string } {
    const own = this.status?.reblog ?? this.status
    const b = this.liveBluesky !== undefined && post.id === own?.id ? this.liveBluesky : post.bluesky
    return {
      reply: b?.replyDisabled ? REPLY_OFF_HINT : '',
      quote: b?.embeddingDisabled ? QUOTE_OFF_HINT : '',
    }
  }

  // A post whose author limited replies never opens a composer.
  private onReply = (e: Event) => {
    const post = this.status?.reblog ?? this.status
    if (!this.canAct || !post || this.limits(post).reply) return
    window.dispatchEvent(new CustomEvent('caribou:compose', { detail: { inReplyTo: post, invoker: e.currentTarget } }))
  }

  // Bluesky only. The composer checks the post's limits again on submit.
  private onQuote = (e: Event) => {
    const post = this.status?.reblog ?? this.status
    if (!this.canAct || !post?.bluesky || this.limits(post).quote) return
    window.dispatchEvent(new CustomEvent('caribou:compose', { detail: { quote: post, invoker: e.currentTarget } }))
  }

  private onFavourite = () => {
    if (this.canAct && this.status) void toggleFavourite(this.status)
  }

  private onBoost = () => {
    if (this.canAct && this.status && this.canBoost(this.status.reblog ?? this.status)) {
      void toggleReblog(this.status)
    }
  }

  private onBookmark = () => {
    if (this.canAct && this.status) void toggleBookmark(this.status)
  }

  // Mastodon: nobody boosts a direct post, and only its author boosts a
  // followers-only one.
  private canBoost(post: Status): boolean {
    if (post.visibility === 'direct') return false
    if (post.visibility === 'private') return this.ownPost
    return true
  }

  private renderActions(post: Status) {
    const f = this.liveFields ?? actionFields(post)
    const off = !this.canAct
    const boostable = this.canBoost(post)
    // Signed in on another network: say which account would act.
    const signIn = this.actNetwork
      ? `Sign in with a ${this.actNetwork === 'bluesky' ? 'Bluesky' : 'Mastodon'} account to`
      : 'Sign in to'
    const boostHint = !boostable
      ? 'This post cannot be boosted'
      : off ? `${signIn} boost` : ''
    // A Bluesky bar has one more control, so its big counts are short
    // (2.1K). A Mastodon count is as it was.
    const count = (n: number) => n <= 0 ? '' : post.bluesky ? shortCount(n) : String(n)
    // The label names the action; the description carries the count and
    // the hint a mouse user reads in the title.
    const describe = (...parts: string[]) => parts.filter(Boolean).join('. ')
    const hint = (verb: string) => off ? `${signIn} ${verb}` : ''
    // The post's own limits (Bluesky) say why, when signing in would not help.
    const limits = this.limits(post)
    const replyHint = limits.reply || hint('reply')
    const quoteHint = limits.quote || hint('quote')
    return html`
      <div class="actions" role="group" aria-label="Post actions">
        <caribou-icon-button class="reply" variant="ghost" icon="messageCircle" label="Reply"
          count=${count(f.repliesCount)} hint=${replyHint}
          description=${describe(plural(f.repliesCount, 'reply', 'replies'), replyHint)}
          ?soft-disabled=${off || !!limits.reply}
          @click=${this.onReply}></caribou-icon-button>
        <caribou-icon-button class="boost" variant="ghost" icon="repeat2" label=${f.reblogged ? 'Undo boost' : 'Boost'}
          pressed=${f.reblogged ? 'true' : 'false'}
          count=${count(f.reblogsCount)} hint=${boostHint}
          description=${describe(plural(f.reblogsCount, 'boost', 'boosts'), boostHint)}
          ?soft-disabled=${off || !boostable}
          @click=${this.onBoost}></caribou-icon-button>
        <caribou-icon-button class="favourite" variant="ghost" icon="star" label=${f.favourited ? 'Unfavourite' : 'Favourite'}
          pressed=${f.favourited ? 'true' : 'false'}
          count=${count(f.favouritesCount)} hint=${hint('favourite')}
          description=${describe(plural(f.favouritesCount, 'favourite', 'favourites'), hint('favourite'))}
          ?soft-disabled=${off}
          @click=${this.onFavourite}></caribou-icon-button>
        <caribou-icon-button class="bookmark" variant="ghost" icon="bookmark" label=${f.bookmarked ? 'Remove bookmark' : 'Bookmark'}
          pressed=${f.bookmarked ? 'true' : 'false'}
          hint=${hint('bookmark')} description=${hint('bookmark')}
          ?soft-disabled=${off}
          @click=${this.onBookmark}></caribou-icon-button>
        ${post.bluesky ? html`<caribou-icon-button class="quote" variant="ghost" icon="quote" label="Quote"
          hint=${quoteHint} description=${quoteHint}
          ?soft-disabled=${off || !!limits.quote}
          @click=${this.onQuote}></caribou-icon-button>` : nothing}
        ${!this.mounted && httpUrl(post.url) ? html`<span class="more-space" aria-hidden="true"></span>`
          : this.mine ? this.renderOwnMenu(post) : this.renderMenu(post)}
        ${this.mine ? html`<p class="redraft-status" role="status">${this.redraftNote ?? ''}</p>` : nothing}
      </div>
    `
  }

  // Every post with a web address has Copy link, for a signed-out reader
  // too. Mute and Block need a reader who can act on another's post; "Act as
  // another account" needs a second account.
  private renderMenu(post: Status) {
    const acct = post.account.acct
    const { muting, blocking } = this.authorRel
    const links = this.renderLinkItems(post)
    const moderates = this.canAct && !this.ownPost
    if (links === nothing && !moderates && !this.actAsShown) return nothing
    // Native: items in a <caribou-menu> (README, "Shared controls").
    return html`<caribou-menu class="more" anchored icon="ellipsis" label=${`More actions for post by @${acct}`}>
      ${links}
      ${this.renderAboutItem()}
      ${moderates ? html`<button type="button" class="menu-item" data-action="mute"
          @click=${this.onMute}>${muting ? 'Unmute' : 'Mute'} @${acct}</button>
        <button type="button" class=${blocking ? 'menu-item' : 'menu-item danger'} data-action="block"
          @click=${this.onBlock}>${blocking ? 'Unblock' : 'Block'} @${acct}</button>
        <button type="button" class="menu-item danger" data-action="report" @click=${this.onReport}>Report post…</button>` : nothing}
      ${this.renderActAsItem()}
    </caribou-menu>`
  }

  private renderAboutItem() {
    return this.mounted
      ? html`<button type="button" class="menu-item" data-action="about" @click=${this.onAbout}>About the writer</button>` : nothing
  }

  /** The server the post's ids are of. A page that does not say it is the reader's own. */
  get server(): string {
    return this.instance || (findShell(this)?.getAttribute('instance') ?? '') || activeUser.peek()?.server || ''
  }

  /** Puts this post's writer in the side bar, when a post is on screen here. */
  choosePost(say = false): void {
    const link = this.shownAuthor && conversationLink(this)
    if (link) choosePost(link, this, { say })
  }

  // A click on the edge of the post, beside its text and its controls: a tap
  // on the text opens the thread (`_open-on-tap.ts`).
  private onEdge = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || window.getSelection()?.toString()) return
    for (const node of e.composedPath()) {
      if (node === e.currentTarget) break
      if (node instanceof Element && node.matches('.body, a, button, .actions')) return
    }
    this.choosePost()
  }

  // Beside the feed when the side bar is there, else in a sheet.
  private onAbout = async () => {
    if (window.matchMedia(SIDE_BAR).matches) this.choosePost(true)
    else {
      const [id, route, generation] = [this.status?.id, routeKey(window), ownerGeneration()]
      const { openWriter } = await import('./caribou-writer-sheet.js')
      // The page, the post or the reader changed while the code loaded.
      if (!stillOn(this, window, route) || this.status?.id !== id || ownerGeneration() !== generation) return
      await openWriter(this)
    }
    if (this.isConnected) void this.focusIn('caribou-menu.more')
  }

  // The post's address on its own server (or bsky.app), not Caribou's.
  private renderLinkItems(post: Status) {
    const url = this.mounted ? httpUrl(post.url) : undefined
    if (!url) return nothing
    // A list, not one template: happy-dom drops a child binding at the top
    // level of a template (README, Tests).
    return [
      html`<button type="button" class="menu-item" data-action="copy-link" @click=${() => this.onCopyLink(url)}>Copy link</button>`,
      typeof navigator.share === 'function'
        ? html`<button type="button" class="menu-item" data-action="share" @click=${() => this.onShare(url)}>Share…</button>`
        : nothing,
    ]
  }

  // The toaster is a live region, so a screen reader hears the result.
  // Focus goes back to More by hand: WebKit does not focus a tapped button,
  // so the menu does not know that focus was inside.
  private async onCopyLink(url: string) {
    try {
      // No `clipboard` outside a secure context: that throws here too.
      await navigator.clipboard.writeText(url)
      toast('info', 'Link copied')
    } catch {
      toast('error', `Could not copy the link: ${url}`)
    }
    void this.focusIn('caribou-menu.more')
  }

  private async onShare(url: string) {
    try {
      await navigator.share({ url })
    } catch (err) {
      // The reader closed the share sheet: nothing went wrong.
      if ((err as { name?: unknown } | null)?.name !== 'AbortError') toast('error', 'Could not share the link.')
    }
    void this.focusIn('caribou-menu.more')
  }

  private renderActAsItem() {
    return this.actAsShown
      ? html`<button type="button" class="menu-item" data-action="act-as" @click=${this.onActAs}>Act as another account…</button>`
      : nothing
  }

  private onActAs = async () => {
    const post = this.status?.reblog ?? this.status
    if (!post || !this.actAsShown) return
    await openActAs(post)
    if (this.isConnected) void this.focusIn('caribou-menu.more')
  }

  // The server and the first client render show the plain mark; a reader
  // who can ask the server for the history gets a button after mount.
  private renderEdited(editedAt: string) {
    const when = this.relativeTime ? formatRelativeTime(editedAt) : absoluteLabel(editedAt)
    return this.canEdit
      ? html`<caribou-button class="edited" data-action="history" hint=${`Edited ${when}`}
          label=${`Edited ${when}. Show edit history`} @click=${this.onHistory}>edited</caribou-button>`
      : html`<span class="edited" title=${`Edited ${when}`}>edited</span>`
  }

  private renderOwnMenu(post: Status) {
    // Native: items in a <caribou-menu> (README, "Shared controls").
    return html`<caribou-menu class="more" anchored icon="ellipsis" label="More actions for your post">
      ${this.renderLinkItems(post)}
      ${this.renderAboutItem()}
      ${this.canEdit ? html`<button type="button" class="menu-item" data-action="edit" @click=${this.onEdit}>Edit</button>` : nothing}
      <button type="button" class="menu-item danger" data-action="delete" @click=${this.onDelete}>Delete</button>
      <button type="button" class="menu-item danger" data-action="redraft" @click=${this.onRedraft}>Delete &amp; redraft</button>
      ${this.renderActAsItem()}
    </caribou-menu>`
  }

  // Avatars sometimes truncate mid-response under CDN load
  // (`net::ERR_CONNECTION_CLOSED` arrives with a 200 status — the headers
  // landed but the bytes didn't). Bounded retry: clear `src`, restore it
  // after a short backoff, give up after two attempts and dim the broken
  // avatar so layout stays intact. The retry budget resets when `src`
  // changes (status update → new URL).
  private onAvatarError = (e: Event) => {
    const img = e.currentTarget as HTMLImageElement
    const currentSrc = img.src
    if (this.retryUrl !== currentSrc) {
      this.retryUrl = currentSrc
      this.retries = 0
    }
    if (this.retries >= 2) {
      img.style.opacity = '0.4'
      return
    }
    this.retries += 1
    img.removeAttribute('src')
    this.retryTimer = setTimeout(() => {
      // A render during the backoff may have written a newer URL; keep it.
      if (!img.hasAttribute('src')) img.setAttribute('src', currentSrc)
    }, 300 * this.retries)
  }

  // Mention links in the body point at the author's instance. Route a plain
  // click on one to Caribou's own profile page instead, leaving the HTML
  // string alone: the sanitizers and the hydration digest never see a change,
  // and without JavaScript, or on a new-tab click, the link still opens the
  // instance's real profile. A hashtag the post lists in `tags` opens
  // Caribou's tag page the same way. Other links are left to the browser.
  //
  // The anchor's `target` is not a guard here, unlike `spaClick`: it comes
  // from the remote server's HTML, not from the reader. A reader who wants a
  // new tab still gets one through the modifier keys or the middle button.
  private onContentClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0) return
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const content = e.currentTarget as HTMLElement
    const a = (e.target as Element).closest?.('a')
    if (!a || !content.contains(a)) return
    // The copy the body shows, so a hashtag or mention an edit added counts.
    const display = this.shownPost()
    const tag = hashtagOf(a, display?.tags)
    if (tag) {
      e.preventDefault()
      const href = tagPath(tag)
      void import('@beatzball/litro-router').then(({ LitroRouter }) => LitroRouter.go(href))
      return
    }
    // A tag in a Bluesky post opens the Bluesky hashtag page (#193).
    const blueskyTag = blueskyTagPathOf(a, display)
    if (blueskyTag) {
      e.preventDefault()
      void import('@beatzball/litro-router').then(({ LitroRouter }) => LitroRouter.go(blueskyTag))
      return
    }
    if (!a.matches('.mention') || a.matches('.hashtag')) return
    const mention = display?.mentions?.find((m) => sameUrl(m.url, a.href))
    if (!mention) return
    e.preventDefault()
    const href = this.profileHref(mention)
    void import('@beatzball/litro-router').then(({ LitroRouter }) => LitroRouter.go(href))
  }

  // A plain click on the post's own text opens its thread, as its time does
  // (`_open-on-tap.ts`). Not on the post the page is already about.
  private tap = new OpenOnTap(() => {
    const post = this.shownPost()
    return post && this.variant !== 'focused' ? statusPermalink(post, this.instance || this.shellInstance) : null
  })

  // `acct` is relative to the instance the status came from. The account
  // URL's host is a last resort for a card that knows no instance: on a
  // server whose web domain differs from its account domain it names the
  // wrong host, and the profile lookup then fails the way a mistyped handle
  // does.
  // The time links to the thread page; a Mastodon post Caribou cannot place
  // on a server links to its own page there, or not at all (`postPath`).
  private renderPermalink(s: Status, time: unknown, label: string): unknown {
    const href = statusPermalink(s, this.instance || this.shellInstance)
    if (href === null) return html`<span class="permalink">${time}</span>`
    // The name says where it goes: the visible time first, so a voice
    // command that names it still works.
    if (!href.startsWith('/')) {
      return html`<a class="permalink" href=${href} rel="noopener noreferrer" target="_blank"
        aria-label=${outsidePermalinkName(label)}>${time}</a>`
    }
    return html`<litro-link class="permalink" href=${href}>${time}</litro-link>`
  }

  private profileHref(account: { acct: string; url?: string | null } & Pick<Status['account'], 'bluesky'>): string {
    return accountPath(account, this.instance || this.shellInstance || hostOf(account.url ?? ''))
  }

  // The page's `pageData` pre-sanitizes on the server with the jsdom-backed
  // sanitizer, and DOMPurify cannot run there (no window), so the server
  // trusts that string. The client re-sanitizes as defense-in-depth for
  // poll-fetched content.
  //
  // One exception: the render that hydrates a server-made shadow root.
  // `unsafeHTML` hydration compares a digest of the HTML string, so a
  // one-character difference between the two sanitizers' output would throw
  // and break the whole page. That string is already in the DOM, so trusting
  // it for this one render exposes nothing new; the next render re-sanitizes.
  //
  // The server test is `typeof window`, not Lit's `isServer`: the unit tests
  // load Lit's node build, where `isServer` is true even with a DOM present.
  private safeContent(content: string): string {
    if (typeof window === 'undefined') return content
    if (this.adoptedServerRender && !this.hasUpdated) return content
    return DOMPurify.sanitize(content, PURIFY_OPTS)
  }

  override render() {
    const s = this.status
    this.hiddenNow = false
    this.renderedPost = false
    this.renderedAuthor = null
    if (!s) return nothing
    if (this.deleted) {
      // The post the reader opened stays, as a note; any other card goes.
      if (this.variant !== 'focused') {
        this.hiddenNow = true
        return nothing
      }
      return html`<article data-variant=${this.variant} class="deleted"><div class="notice">
        <p>You deleted this post.</p>
      </div></article>`
    }
    if (this.moderated) {
      const { verb, account } = this.moderated
      // The button's name carries what it undoes: a description in this
      // root cannot reach the shared button's inner one.
      return html`<article data-variant=${this.variant} class="moderated"><div class="notice">
        <p id="moderated-msg">You ${verb} @${account.acct}.</p>
        <caribou-button class="undo" variant="secondary"
          @click=${this.onUndoModerate}>Undo<span class="vh"> ${verb === 'muted' ? 'mute' : 'block'} of @${account.acct}</span></caribou-button>
      </div></article>`
    }
    // The server and the hydrating render read the status they were given;
    // after mount the effect keeps `liveVerdict` from the newest copy.
    const verdict = this.liveVerdict !== undefined
      ? this.liveVerdict
      : filterVerdict(s, this.filterContext || null)
    // The post the reader opened is never removed: a hide filter, a mute or
    // a block covers it with a note instead.
    const focused = this.variant === 'focused'
    if (!focused && (verdict?.action === 'hide' || this.relHidden)) {
      this.hiddenNow = true
      return nothing
    }
    const why = focused && this.relHidden ? this.relWhy : null
    // Covers compose and the strictest wins (README, "Bluesky views"): the
    // veil, the label, then the filter or relationship cover. Each Show
    // lifts only its own cover; a cover with no Show ends the chain.
    const covers: Cover[] = []
    const shownPost = s.reblog ?? s
    const bsky = this.liveBluesky !== undefined ? this.liveBluesky : shownPost.bluesky ?? null
    if (bsky) {
      const reader = this.blueskyReaderKey
      // Signed out of Bluesky: an author who asked not to be seen so is not.
      if (reader === null && asksNoUnauthenticated(shownPost.account)) {
        return html`<article data-variant=${this.variant} class="filtered labeled"><div class="notice">
          <p>${NO_UNAUTHENTICATED_NOTE}</p>
        </div></article>`
      }
      const fits = decisionFits(bsky.viewerOf, reader)
      const mod = bsky.moderation ?? null
      if (fits && mod && !focused && uiOf(mod, 'contentList')!.filter) {
        this.hiddenNow = true
        return nothing
      }
      if (!fits || !this.blueskySettled) {
        covers.push(this.labelCover(null))
      } else {
        const ui = mod ? uiOf(mod, surfaceOf(focused))! : UNREADABLE
        if (ui.blur) covers.push(this.labelCover(ui))
      }
    }
    // The reader's filters for this post are not known yet, or could not be
    // learned: cover it.
    const checking = this.readerCheck === 'pending' || this.readerCheck === 'failed'
    const unchecked = !verdict && !why && checking
    this.coverIsUnchecked = unchecked
    if (verdict || why || unchecked) {
      const shown = unchecked ? this.uncheckedShown : this.filterShown
      const titles = verdict?.titles.join(', ') ?? ''
      const note = verdict
        ? html`Hidden by filter: <strong>${titles}</strong>`
        : why
        ? html`<span>You ${why.verb} @${why.acct}.</span>`
        : this.readerCheck === 'pending'
        ? html`<span>Checking this post against your filters…</span>`
        : html`<span>Could not check this post against your filters.</span>`
      // The visible word starts the name, so a voice command still finds it.
      // The Show/Hide toggle stays a native button: its aria-controls names
      // a region in this root (README, "Shared controls").
      const name = verdict
        ? `${shown ? 'Hide' : 'Show'} post hidden by filter: ${titles}`
        : why
        ? `${shown ? 'Hide' : 'Show'} post by @${why.acct}`
        : `${shown ? 'Hide' : 'Show'} post not checked against your filters`
      covers.push({
        labeled: false, note, name, canShow: true, shown, toggle: this.onToggleFiltered,
        retry: unchecked && (this.readerCheck === 'failed' || this.retrying)
          ? html`<caribou-button class="retry" variant="secondary" ?loading=${this.retrying}
              @click=${this.onRetryCheck}>Retry<span class="vh"> checking this post</span></caribou-button>`
          : nothing,
      })
    }
    if (covers.length === 0) return html`<article data-variant=${this.variant}>${this.renderPostShown(s)}</article>`
    // A cover with no Show is the only one shown: nothing under it renders.
    const locked = covers.find((c) => !c.canShow)
    const chain = locked ? [locked] : covers
    // The class names the cover the reader is at: the first one not lifted.
    const at = chain.find((c) => !(c.canShow && c.shown))
    return html`<article data-variant=${this.variant} class=${at?.labeled ? 'filtered labeled' : 'filtered'}>${this.renderCovers(s, chain, 0)}</article>`
  }

  // One cover and, when its Show is on, the next one inside it (or the post).
  private renderCovers(s: Status, covers: readonly Cover[], i: number): TemplateResult {
    if (i === covers.length) return this.renderPostShown(s)
    const c = covers[i]!
    const id = i === 0 ? 'filtered-post' : `filtered-post-${i}`
    const shown = c.canShow && c.shown
    // One element around it all: happy-dom drops a child binding at the top
    // level of a template (README, Tests).
    return html`<div class="cover"><div class="notice">
          <p>${c.note}</p>
          ${c.canShow
            ? html`<button type="button" class="filter-toggle" aria-controls=${id}
                aria-expanded=${shown ? 'true' : 'false'} aria-label=${c.name}
                @click=${c.toggle}>${shown ? 'Hide' : 'Show'}</button>`
            : nothing}
          ${c.retry}
        </div>
        ${c.canShow
          ? html`<div class="filtered-post" id=${id} ?hidden=${!shown}>${shown ? this.renderCovers(s, covers, i + 1) : nothing}</div>`
          : nothing}</div>`
  }

  // The cover of a Bluesky post: its labels' names, or (`ui` null) the
  // reader veil's note. Show only when the label allows it; Retry when
  // Caribou could not judge the post.
  private labelCover(ui: BlueskyModerationUi | null): Cover {
    const canShow = ui !== null && !ui.noOverride
    const shown = canShow && this.labelShown
    const note = ui === null ? 'Checking this post against your moderation settings…' : coverNote(ui)
    return {
      labeled: true, note, canShow, shown, toggle: this.onToggleLabel,
      name: `${shown ? 'Hide' : 'Show'} post with a label: ${note}`,
      // Retry fetches as the reader: with no Bluesky reader there is none.
      retry: this.blueskyReaderKey !== null && (ui === null || ui.reasons.some(isFailClosed))
        ? html`<caribou-button class="retry" variant="secondary" ?loading=${this.moderationRetrying}
            @click=${this.onRetryModeration}>Retry<span class="vh"> checking this post</span></caribou-button>`
        : nothing,
    }
  }

  private renderPostShown(s: Status): TemplateResult {
    this.renderedPost = true
    return this.renderPost(s)
  }

  private renderPost(s: Status): TemplateResult {
    // For reblogs the rendered post is the inner status — boosts ARE the
    // inner post in Mastodon's data model. The wrapper carries only the
    // booster's account + a createdAt for "when this was boosted to my
    // timeline". Render the inner content as the body, prepend a small
    // attribution row that names the booster.
    const display = withEdit(s.reblog ?? s, this.liveEdit)
    const quote = this.liveQuote !== undefined ? this.liveQuote : display.quote
    const dt = display.createdAt
    const timeLabel = this.relativeTime ? formatRelativeTime(dt) : absoluteLabel(dt)
    const boostName = s.reblog ? (s.account.displayName || s.account.username) : null
    const authorName = display.account.displayName || display.account.username
    // A post with a content warning shows only the warning until the reader
    // opens it. The body region is empty until then, so no media or link
    // card loads.
    const warning = display.spoilerText ?? ''
    const bodyShown = warning === '' || this.warningOpen
    // A Bluesky post's media labels cover its media, its cards and their
    // images; its avatar label blurs the author's avatar (README, "Bluesky
    // views"). A Mastodon post has no `bluesky` field: none of this applies.
    const live = this.liveBluesky !== undefined && display.id === (s.reblog ?? s).id ? this.liveBluesky : display.bluesky
    const mod = live ? live.moderation ?? null : null
    const mediaUi = uiOf(mod, 'contentMedia')
    const mediaCovered = mediaUi?.blur === true
    const mediaLocked = mediaCovered && mediaUi!.noOverride
    const imagesHidden = mediaCovered && (mediaLocked || !this.mediaShown)
    const cardOf = (c: PreviewCard): PreviewCard => imagesHidden && c.image ? { ...c, image: null } : c
    const linkCard = bodyShown && display.card && !display.mediaAttachments?.length ? display.card : null
    const recordCard = bodyShown ? display.bluesky?.recordCard ?? null : null
    // A Bluesky video with a playlist plays in place, only when its media
    // is shown (README, "Bluesky video", rules 9 and 11). Covered, it has
    // the media notice and Show even with no thumbnail.
    const video = !!linkCard && !!display.bluesky && linkCard.type === 'video' && !!httpUrl(linkCard.embedUrl)
    const playable = video && !imagesHidden
    const avatarBlurred = uiOf(mod, 'avatar')?.blur === true
    this.renderedAuthor = { account: display.account, blurred: avatarBlurred }
    // Permalink: anchor on the timestamp, not the whole article — wrapping the
    // <article> would put the post-content links (hashtags, mentions, external
    // urls) inside an <a>, and the HTML parser closes the outer anchor when
    // it sees the inner one. The timestamp anchor is the no-JS-safe primitive.
    // `<litro-link>` keeps that anchor (the server renders it) and turns a
    // plain click into a client-side navigation to the thread.
    //
    // The author link is a sibling of the permalink, never around it: avatar,
    // name and acct are one link, so a keyboard user tabs once and a screen
    // reader hears the name once (the avatar's `alt` is empty).
    // One element around it all: happy-dom drops a child binding at the
    // top level of a template (README, Tests).
    // Show more / Show less stays a native button: its aria-controls names
    // the body in this root (README, "Shared controls").
    return html`<div class="post" @click=${this.onEdge}>
        ${boostName
          ? html`<div class="boost-attribution">
                   <caribou-icon class="boost-icon" name="repeat2"></caribou-icon>
                   <span><a href=${this.profileHref(s.account)} @click=${spaClick}>${boostName}</a> boosted</span>
                 </div>`
          : this.pinned
          ? html`<div class="boost-attribution pinned"><caribou-icon name="pin"></caribou-icon><span>Pinned</span></div>`
          : nothing}
        <div class="row">
          <div class="body" @pointerdown=${this.tap.onPointerDown} @mousedown=${this.tap.onMouseDown}
            @click=${this.tap.onClick} @auxclick=${this.tap.onAuxClick}>
            <header>
              <a class="author" href=${this.profileHref(display.account)} @click=${spaClick}>
                <img src=${display.account.avatarStatic || display.account.avatar}
                     class=${ifDefined([avatarShape(display), avatarBlurred ? 'blurred' : ''].filter(Boolean).join(' ') || undefined)}
                     alt=""
                     width="48" height="48"
                     loading="lazy"
                     decoding="async"
                     @error=${this.onAvatarError} />
                <strong ?data-title-name=${!!threadTitleName({ ...display, bluesky: live ?? undefined })}>${authorName}</strong>
                <span class="acct">@${display.account.acct}</span>
              </a>
              ${this.renderPermalink(display, html`<time datetime=${dt}>${timeLabel}</time>`, timeLabel)}
              ${display.editedAt ? this.renderEdited(display.editedAt) : nothing}
            </header>
            ${warning
              ? html`<div class="warning">
                       <p class="spoiler">${warning}</p>
                       <button type="button" class="cw-toggle" aria-controls="status-body"
                         aria-expanded=${this.warningOpen ? 'true' : 'false'}
                         @click=${this.onToggleWarning}>${this.warningOpen ? 'Show less' : 'Show more'}</button>
                     </div>`
              : nothing}
            <div class="status-body" id="status-body" ?hidden=${!bodyShown}>
              ${bodyShown ? html`<div class="status-content" @click=${this.onContentClick}>${unsafeHTML(this.safeContent(display.content ?? ''))}</div>` : nothing}
              ${bodyShown && display.poll ? html`<caribou-status-poll .status=${display} ?interactive=${this.canAct}></caribou-status-poll>` : nothing}
              ${bodyShown && display.mediaAttachments?.length ? html`<caribou-status-media .media=${display.mediaAttachments} ?sensitive=${display.sensitive === true || mediaCovered} ?no-override=${mediaLocked} ?revealed=${warning !== ''}></caribou-status-media>` : nothing}
              ${playable ? html`<caribou-bluesky-video .card=${linkCard}></caribou-bluesky-video>` : nothing}
              ${linkCard && !playable ? html`<caribou-status-link-card .card=${cardOf(linkCard)} ?play=${!!display.bluesky && linkCard.type === 'video'}></caribou-status-link-card>` : nothing}
              ${recordCard ? html`<caribou-status-link-card .card=${cardOf(recordCard)}></caribou-status-link-card>` : nothing}
              ${mediaCovered && (video || linkCard?.image || recordCard?.image)
                ? html`<p class="media-label">${imagesHidden ? 'Media hidden by a content label' : 'Media with a content label'}
                    ${mediaLocked ? nothing : html`<button type="button" class="media-toggle" aria-pressed=${this.mediaShown ? 'true' : 'false'}
                      @click=${this.onToggleMedia}>${this.mediaShown ? 'Hide' : 'Show'}<span class="vh"> media</span></button>`}</p>`
                : nothing}
              ${bodyShown && quote ? html`<caribou-status-quote .quote=${quote} instance=${this.instance} filter-context=${this.filterContext}></caribou-status-quote>` : nothing}
            </div>
            ${this.renderActions(display)}
          </div>
        </div>
      </div>`
  }
}
