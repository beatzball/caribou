# caribou-app

The Caribou web app: [Litro](https://github.com/beatzball/litro) with the Lit
adapter.

```
pnpm --filter caribou-app dev        # dev server
pnpm --filter caribou-app build      # production build → dist/
pnpm --filter caribou-app test       # vitest: unit + component + SSR
pnpm --filter caribou-app test:e2e   # playwright
```

## Layout

| path | holds |
|---|---|
| `pages/` | One file per route. Nothing else — every `.ts` file here becomes a route. |
| `components/` | Custom elements and their helpers (`_name.ts` = helper, not an element). |
| `server/` | Nitro routes, API handlers and server-only libraries. Import h3 functions from `nitro/h3`, never from `h3`. For the address of a request use `requestURL()` (`server/lib/request-url.ts`). |
| `tests/` | `unit/`, `integration/` (SSR output), `e2e/` (Playwright). Component tests sit in `components/__tests__/`. |

## Contrast rules (#288)

1. Normal-size muted text and active boost/repost counts reach 4.5:1 on
   canvas, panel, field and hover surfaces in both themes and networks.
   Check each underlying surface with hover cleared, then check hover separately.
2. Thread ancestors keep fully opaque text, links and action counts.
   Spacing and the focused post's larger body distinguish thread positions.
3. Enabled input and textarea placeholders use an explicit color and opacity
   and reach 4.5:1 on the field fill in both browser engines and themes.
4. Unfocused text-entry controls have a boundary reaching 3:1 against both
   the field fill and the surrounding surface. Decorative borders keep their
   separate token.
5. Keyboard focus on media overlays stays visible over any image: opaque
   backing and contrasting inner/outer strokes give an image-independent
   indicator in both themes. Full-image focus strokes paint above image/video
   children inside the clipped grid. Rendered pixels verify both strokes over
   white and mixed images, GIF posters and playing GIF frames.

## Link previews

`server/lib/link-preview.ts` makes each page's description, canonical link and
`og:` tags from its page data. Another site keeps a copy of a preview, so it
has only what every visitor sees with no click. The server's page title names
an account only when the preview does:

| page | preview |
|---|---|
| a profile | the name, the bio, the avatar |
| a post | the author, the text, the first image (else the avatar) |
| a post with a content warning | the warning only, and the avatar |
| sensitive or covered media | the text, and the avatar |
| a covered, hidden, limited or suspended account; a covered post; a post that is not public or unlisted | the route's name and Caribou's own picture |
| a page that did not load, or needs sign-in | the route's name and Caribou's own picture |

A Bluesky decision that is missing counts as covered. An account that set
`noindex`, and a page with nothing to show, also send `robots: noindex`.

The canonical address has no query. A post's is its author's server's id, so
it is the same for every reader; when that id is not known there is no
canonical link, and also none for an account that is not shown. The browser
removes the link when the reader goes to another page: a phone's Share uses it.

`public/robots.txt` lets crawlers in, but not to the API, sign-in, search or
the older pages of a list, which each cost a request to another server.

## The front page

`/` shows the sign-in and, below it, up to six popular public posts. The
server chooses them (`server/lib/front-posts.ts`), and every visitor gets the
same ones: nothing about the reader is read or sent.

1. **Sources.** `trends/statuses` of `FRONT_PAGE_SERVER` (docs/deploy.md) and
   Bluesky's Discover feed. Three of each, one after the other. When one list
   is short or missing, the other fills it up. The page names both sources.
2. **Left out:** a post with a content warning, marked sensitive, a reply or a
   boost, or not public; a Mastodon author with `noindex`, `indexable: false`
   or `discoverable: false`; any Bluesky label on the post or its author,
   which includes `!no-unauthenticated`. A quoted post follows the same rule.
   Also a post with a field that is not what it should be, and only that post.
3. **Time.** A page never waits for a list (`server/lib/front-lists.ts`). The
   lists load when the server starts. A visit after 5 minutes asks for a new
   one in the background, and shows the last one until it comes, for an hour
   at most. After a failure, no request for one minute.
4. **No list (yet):** the page has only the sign-in, and no error.
5. A post is plain text with one still picture and a link to its page in
   Caribou (`caribou-front-posts.ts`). It is not a full card, so `/` stays small.
6. **The scene** (`caribou-ridge.ts`) is a drawing in the server's HTML
   (`_ridge-art.ts`), hidden from screen readers. The herd stands still. Light
   walks through the aurora, and every 20 seconds a star (in the light theme,
   some birds) flies over, clear of the words (`_flight-path.ts`); one or two caribou look up at
   it. It moves only after the app starts, on the screen, in a tab that shows,
   and without reduced motion; else no timer runs. Its Stop motion button
   holds for later visits too (`caribou.motion`). The drawing grows up to
   1640 px; on a wider page its land goes on to both sides, so no animal
   stands behind the words.

## Pictures

`picture(name)` in `components/_picture.ts` is a drawing for a state with
nothing else to show: `home`, `quiet` (no notifications), `search` (no
result), `lost` (page not found) and `end` (the end of a feed).

1. The text beside it says the state. The drawing is hidden from screen
   readers and does not move.
2. Compose `pictureBox` where you use it. It keeps the place, so nothing
   moves when the drawing comes.
3. The drawings load when the first one shows, so a page without one pays
   nothing. When they cannot load, the place stays empty; the page is not
   loaded again for them. A page that the server renders with a drawing also
   imports `caribou-picture.js` itself.
4. Dark theme is night, light theme is day (`light-dark()`; a browser without
   it shows the night). The ground is `--bg-0`, the page's own background.
5. "This page could not load" is in the app's first chunk and may be offline,
   so it has a small drawing of its own.

`public/og-image.png` is a screenshot of `assets-src/og-image.svg`
(`scripts/build-icons.mjs` says how).

## Post links

**Report** (More menu on a post and on a profile) opens
`components/caribou-report-dialog.ts`, loaded on first use. It names where
the report goes before anything is sent, and says that the moderators see
who sent it. Mastodon: the reader's own server (`POST /api/v1/reports`); for
an account on another server the reader can also send a copy there, without
their name (`forward`, off by default). Bluesky: Bluesky's moderation
service, through the reader's PDS (`atproto-proxy`); other labelers the
reader follows are not offered. With no answer, a timeout or a 5xx the report
may have arrived: the dialog says so, and the reader decides about a second
one. On a profile, Report does not wait for the relationship. A test never sends a report to a real server.

Every card with a web address has a More menu with **Copy link** and, where
`navigator.share` exists, **Share…**, signed in or out, on both networks.
The address is the post's own (`status.url`: its server, or bsky.app), and
for a boost the boosted post's. A toast says "Link copied"; if the clipboard
refuses, the error toast shows the address. A closed share sheet says
nothing. Both need JavaScript, so the menu is added after mount and the
server render equals the first client render. Both reserve the menu's space
(`.more-space`, silent and not focusable), so no button moves and the card
keeps its height when it arrives. Focus goes back to More after either item.

**A tap on the post's text** opens its thread (`components/_open-on-tap.ts`),
like its time link, which stays the way in for the keyboard and a screen
reader. Not on a link, a button, media, a poll, a link card, a quoted post
(it opens its own thread) or the action bar, and not on the post the page is
about. A press that is held (500 ms), drags, selects text, clears a selection
or closes a menu does only that. Ctrl, Cmd or the middle button opens a new
tab. A new control in the post's body that is not a link or a button goes in
`OWN_MEANING` there. A component with a popover calls `watchPopovers`
(`components/_open-popovers.ts`), so that a press knows one is open.

## In this conversation

`<caribou-conversation>` in the side bar of a thread (1024 px and wider)
lists the people in it. The page puts it in the shell's `aside` slot.

1. It uses the thread that is already loaded. It makes no request.
2. It lists the authors of the posts on screen. A post that is hidden,
   covered or waits for a check names nobody: each card says whose post it
   shows (`shownAuthor`), and the thread tells the list. Before that the
   server's list shows, behind the same veil as the posts.
3. The list changes only when the reader chooses, or when the thread itself
   changes. It never follows the scroll. It stays in reach, so a choice can
   be ended from anywhere. One person alone makes no list, and ends a
   choice. A long thread shows eight people first. Two people with one name
   show their handles.
4. Choosing a person dims the posts of the others. Dimmed text takes `--fg-muted`,
   so it stays at 4.5:1; links in a post's text keep their color. Only
   pictures fade (`--caribou-picture`). Never dim with `opacity` on text. The chosen
   posts have a line at their edge, so color is not the only sign. Nothing
   moves.
5. Choosing the person again, or Escape, ends it. Escape does nothing here
   while the reader types, or while a menu or a dialog is open. The start and
   the end of a choice are announced.
6. It says when replies can be missing: the thread started on another server,
   or the post counts more replies than there are. It names that server only
   when the post that started the thread is on screen.
7. The choice lives in `_conversation.ts`, one for each app shell. It ends
   when the reader leaves the thread, and is never stored.
8. Without JavaScript the people are disabled buttons, so the Tab key does
   not stop on something that does nothing.

## The writer

`<caribou-writer>` in the side bar says who wrote the chosen post: the bio,
the follow in both directions, and people the reader follows who follow them.

1. The reader chooses a post by a click on its edge (beside the text and the
   controls), with `j` and `k`, or with About the writer in the More menu.
   A tap on the text still opens the thread ("Post links"). A line at the
   post's end edge marks it. Scrolling never chooses.
2. A thread shows the writer of its main post until the reader chooses
   another, also when the replies cannot load. A choice scrolls the side bar
   to the panel when a long list of people is above it; the feed stays. The panel shows what the post's card shows now, not a copy from
   the moment of the choice (`followCard` in `_conversation.ts`). When the
   card is hidden, covered or gone, or shows another post, there is no writer.
3. It asks the server 300 ms after the choice, so stepping with `j` asks
   only for the post the reader stops on. It keeps 50 answers in memory and
   forgets them when the account changes. An answer for an earlier choice or
   an earlier account is dropped.
4. It asks nothing when the reader is signed out, on another network, or on
   another Mastodon server than the post (account ids belong to one server),
   and nothing about the reader. That server is the card's own at the choice,
   not the one the page around it names. It then shows what the post itself says.
5. Below 1024 px there is no side bar, and it asks nothing. About the writer
   opens the same panel in a sheet (`caribou-writer-sheet.ts`). It closes with
   its card, on Back or Forward, and when the account changes; it does not
   open when one of these happened while its code loaded.
6. A bio is cleaned like a profile's. On Bluesky the panel and
   the profile page ask the same function (`profileDecision`). Until the
   profile is here and fully checked, or when it is covered, there is no bio,
   no clear picture and no "Followed by". A person whom the
   reader muted or blocked, or whom their moderation hides, is counted but
   not named; on Mastodon one more read asks about the first 10 of them.
7. The code loads on the first choice.

## Your private note

`<caribou-note>` in the writer panel is the reader's own note about that
person.

1. **Mastodon** has private notes: the note comes with the relationship and
   goes to `POST accounts/:id/note` on the reader's own server. The box shows
   only once the relationship is read, so a save never covers a note the
   reader did not see. It reads the note again when the box gets focus.
2. **Bluesky** has none. The note stays in this browser, in
   `caribou.notes.<userKey>`, and the panel says so. A sign-out deletes the
   notes with the drafts and settings; after a 401 they are in the kept data
   ("Kept data").
3. A note goes to no other server, and never into a log, a toast, an address
   or the page data.
4. It saves one second after the last key, when the reader leaves the box, on
   Ctrl or Cmd and Enter, when the panel goes away and when the page is
   hidden. Text that is not saved is in `_note-edits.ts`: one entry for each
   reader account and person, in memory. Every box reads it, so a box that
   closes and opens again shows the same save.
5. A save that fails keeps the text, says so and offers Try again. When no
   box for that person is on the page, a toast says it once, without the text.
6. While text is not saved, the browser asks before it leaves the page
   (`beforeunload`, only then: it can keep a page out of the page cache).
   Safari on a phone does not ask.
7. The text goes out with the client of the account that wrote it, never as
   another one. An account switch waits for the saves that are out, at most 5
   seconds (`beforeSwitch`). A sign-out deletes the text.
8. The panel says who can read the note: not that person, but on Mastodon the
   people who run the reader's server. The privacy page says the same.

## Conventions

**Keyboard focus rules (#289), for Mastodon and Bluesky in both themes.**

1. Phone document scrolling keeps keyboard focus above the fixed navigation,
   including its border and safe-area inset.
2. Skip to content reaches the shell's main region through shadow roots.
   The next Tab starts in the page content, on direct loads and SPA visits.
3. Applying new posts from the focused banner moves focus to the resulting
   list after rendering, including a Bluesky gap replacement. Focus elsewhere
   stays where the reader left it.
4. Removing a focused attachment moves focus to the next Remove control,
   else the previous one, else Add media. Background upload changes and
   removals made while focus is elsewhere do not take focus.
5. Removing a focused toast moves focus to a surviving toast control or the
   connected previous work target. Timeout and stack eviction follow the
   same rule. An action's own focus destination takes precedence.
6. Focus recovery runs after user interaction and rendering; the server
   render still equals the first client render.

**Components are `LitElement`s with decorators.** `@customElement('caribou-x')`,
`@property()` for public inputs, `@state()` for private reactive fields.
`tsconfig.json` sets `experimentalDecorators` and turns `useDefineForClassFields`
off; both are required for Lit's decorators.

**A page's tag comes from its file path**, not from the class: `pages/about.ts`
must register `page-about`, `pages/@[handle]/[statusId].ts` must register
`page-handle-statusid`. The build prints the tag for each route in
`routes.generated.ts`. A bracket may follow a prefix, so `pages/@[handle].ts`
is the route `/@:handle`. One rule comes from a patch on `@beatzball/litro`
(`patches/`), until Litro has it upstream: `pages/index.ts` is `page-index`,
not `page-home`, which `pages/home.ts` owns.

**Every element has a shadow root, so styles live in the element.** A rule in
the document stylesheet does not reach inside one. Write `static styles` with
`css`, and use the design tokens (`var(--space-4)`, `var(--fg-1)` …), which do
inherit through shadow roots. There are no utility classes. Pages compose
`pageReset` from `@beatzball/litro/runtime`; components that need
`box-sizing: border-box` compose `boxReset` from `components/_shared-styles.ts`.

**Pass data down with bindings.** `attr=${value}` for strings, `.prop=${value}`
for objects and arrays, `?attr=${bool}` for booleans, `@event=${handler}` for
listeners. Property bindings work during server rendering, so a page hands its
`serverData` to a child with `.status=${status}` and the child renders it on
the server.

**The first client render must equal the server render.** Lit hydrates by
walking the server HTML against the first client render; a difference throws.
The server never runs `connectedCallback`, `firstUpdated` or `updated`, and has
no `window`. So `render()` must not read `window`, `location`, `localStorage`,
the clock, or any state the server did not have. Read those in `firstUpdated()`
(or later) into a `@state()` field and let the element render again.
The active client's `capabilities` follow the same rule: the server does not
know the account, so read them in `firstUpdated()` or later
(`packages/mastodon-client/README.md`, "Public API").

**`app.ts` stays a two-line bootstrap.** LitElement looks for Lit's hydration
support once, when its own module runs. Importing the support on the first
line is not enough: the bundler moves LitElement into a shared chunk, the
entry imports that chunk statically, and a static import runs before the body
of the module that imports it. LitElement then runs first, is never patched,
and every server-rendered element renders a second copy of itself beside the
server's markup instead of hydrating it — with no error. So `app.ts` imports
only the support and loads the rest (`app-main.ts`) with a dynamic `import()`.
Put new client start-up code in `app-main.ts`, never in `app.ts`.
`tests/e2e/hydration-bootstrap.spec.ts` guards this.

**The HTML names the scripts of its page.** Litro prints them as
`modulepreload` links after the content. In the head they would compete with
the posts and with the forward from `/` (issue #355 has the numbers).
`tests/e2e/module-preload.spec.ts` compares the links with what a page loads.

**The code that only the server runs stays out of the public files.** Litro's
build takes out `pageData` and what only it imports. Call `definePageData` by
its own name, at the top level of the page file, or it cannot.

**The compose dialog loads on first use** (`components/_composer.ts`). The
shell prints only its tag. The code loads when a signed-in reader's page is
idle, or on the first `caribou:compose`, which is kept and sent again when the
dialog can hear it. Do not import `caribou-compose-dialog.ts` from a page or a
component: every reader would download it. Code that must not lose anything
when compose cannot open (Delete & redraft) awaits `composerReady()` first.
`tests/e2e/compose-load.spec.ts` covers this.

**A deploy must not strand a browser on the old build.** Vite names every
chunk under `/_litro/assets/` by its hash, and those are cached for a year;
the entry `/_litro/app.js` keeps its name and is served `no-cache`. The page
loads it as `app.js?v=<hash of app.js>` (Litro does this), so a browser that
kept an old entry never meets it again. That only works while no chunk imports
`app.js`: `litroEntryPlugin()` in `vite.config.ts` keeps shared code out of it.
A tab that stays open across a deploy loads the target URL in full when a
page chunk fails to load (`components/_stale-build.ts`). Not once the page
is leaving: WebKit and Firefox fail a dynamic import still loading when the
page navigates away (the Bluesky chunk on a Bluesky page, or the page chunk
of a full load of `/` the reader leaves at once), and a reload then would
cancel the reader's navigation. The `vite:preloadError` listener and the
route actions share one leaving flag. `beforeunload` sets it; `pageshow`
and the reader's next `pointerdown` or `keydown` clear it, so a leave that
did not happen (a download, Stop) does not turn the recovery off.
`pagehide` sets it again, in case a tap or a key while a slow page leaves
turned it off and an engine drops an import after `pagehide` (not seen in
a real engine yet; #322).
When a full load would not help (offline, or the chunk is missing in this
build too), `caribou-load-failed.ts` takes the place of the old page, with the
shell and a Retry button. The router has set the address by then, so the old
page must not stay under it. Retry asks `/api/health` and loads the page when
it answers, whatever `navigator.onLine` says; nothing retries by itself. On a
full load the server's page stays.
During a rolling deploy the HTML of one build can reach the other for its
entry; any query other than none or exactly this build's `?v=` is answered
`no-store` (`server/plugins/app-entry-cache.ts`), so no browser keeps the
wrong app under that URL.
`tests/e2e/stale-build.spec.ts` and `tests/e2e/load-failed.spec.ts` cover this.

**Test for the server with `typeof window === 'undefined'`, not `isServer`.**
Vitest loads `lit` under Node's `node` export condition, so Lit's `isServer`
is `true` in a happy-dom component test even though a DOM exists. A guard on
`isServer` would switch the code off in the tests that cover it. `typeof
window` is right in all three places: the server, the browser and happy-dom.

**On a full page load the server's page stays.** The router hydrates it, then
calls its `onBeforeEnter`, and sets `data-litro-settled` on `<litro-outlet>`.
So `onBeforeEnter` runs after the first render there, and before it on a move
to another page. If an element cannot hydrate, the router warns in the console
and swaps in a second page: both run their lifecycle, so clean up in
`disconnectedCallback`. In an e2e test wait for
`litro-outlet[data-litro-settled]` before interacting.
While a pointer or Space is down, each swap waits for its release, for at most
a second (`components/_swap-hold.ts`): a press on the old page and a
release on the next one make no click. A head script
(`server/lib/press-head.ts`) keeps the presses from before the app runs.

**Page titles and reading structure (#292).**

1. Every route has a descriptive document title on full loads and SPA moves,
   including Back and Forward. Server and client share the route-name resolver.
   Search includes its query; tags keep their case; Blog articles name the post.
2. Profile and thread titles use only identity allowed by moderation. Private
   list names appear after the reader loads them; a missing list keeps the
   generic List title. Server and client share the guard for naming a
   Bluesky thread: both its content and profile decisions must permit it.
   Cards mark permitted author names with `data-title-name`, derived from the
   same status on server and first client render, and after that from the live
   moderation the card's covers use. Title startup reads only
   that rendered marker, even before lazy page/card elements upgrade.
   Only the connected, visible page for the current address may refine its title; a late answer from a
   departed or hidden page cannot overwrite it. The title is ready before the
   router's existing route announcement. No second live region is added.
3. The visible profile name is an h1, including after revealing a covered
   identity. A covered identity has no heading until reveal. Home, Local,
   Public, Bookmarks and threads have one page heading, visually hidden to
   preserve the reading layout. Auth-required branches use only the
   placeholder’s h1, without a hidden reading heading. Server and first
   client render stay equal.
4. Desktop rail cards belong to a named complementary landmark. Search keeps
   its own named landmark. The phone's hidden rail adds no landmarks.

**Links.** `<litro-link href="/x">text</litro-link>` is the default. It renders
a real anchor in its own shadow root, so style the `litro-link` element (color
and text decoration inherit into the anchor). When the anchor itself must carry
state — `aria-current`, a class — write a plain `<a href>` and bind
`@click=${spaClick}` from `components/_spa-link.ts`. The status card's author
link is one: avatar, name and acct are children of one `<a class="author">`.
Build every profile path with `profilePath` from `components/_profile-path.ts`;
it adds the instance host to a local acct.

**Pinned posts** are the first cards of a profile's Posts tab, marked
"Pinned", and on its first page only. They come with that page (Mastodon: a
second request with `pinned=true`; Bluesky: `includePins`), so nothing is
added above the posts later. The Mastodon request can cost only the pins: a
failure, a bad answer, or one more than a second after the posts is a page
with no pins (`pinsInTime`). A pinned post is
not shown again further down: the client, the server's page data and the
profile store each leave it out of the list.

**A refused remote profile.** On `/@name@host` the server asks `host` with
no token. Some servers refuse this server (often by its address) while they
answer a reader's own server.

1. **A refusal is not a dead end.** When `host` answers 401 or 403, and only
   then (`isRefusal` in `server/lib/upstream-cache.ts`), the page data is
   `{ kind: 'refused', host }`. Nothing from `host` is in it. A 404, a 429, a
   5xx or a network error is an error page as before. The server keeps a
   refusal for `REFUSAL_TTL_MS` (60 s) per URL, so it does not ask a refusing
   host again on every visit.
2. **Server render equals first client render.** Both are the loading shell
   ("Loading…"), as for a deferred Bluesky page. The data comes after
   hydration. The page cache never keeps a refused page.
3. **Signed in (a Mastodon account active).** The page renders
   `<caribou-profile>` with no `initial` and no `instance`. The profile looks
   the account up by `name@host` on the reader's server. When that lookup is
   a 404 (the server has not seen the account), it asks
   `/api/v2/search?resolve=true&type=accounts`. It reads that server's
   statuses by that server's own id, as on `/@me`. Those ids belong to the
   reader's server, so the header and each card get that server as their
   `instance`: their links and actions are the reader's server's. When
   neither call finds the account, the profile says "Couldn't find", names
   the handle and links to the account on `host`. Only a 404 means not
   found. Any other failure of either call (a 500, a network error) says
   "Couldn't load", with the handle, the same link and a Retry: the account
   can exist. The "Older posts" link carries a home id
   on a `host` address: opened in a new tab, the server sends that id to
   `host`, is refused again, and the page shows page one (as on `/@me`).
4. **A bare `/@name`.** The cookie host can refuse too. The reader's server
   then looks up `name@<cookie host>`, never the bare name: it may have its
   own account by that name. The links keep `/@name`.
5. **Signed out, or no Mastodon account.** The page says that `host` does
   not allow Caribou to show the profile, asks for a Mastodon account, and
   links to the account's own page on `host`. The loading text and the
   message are one live region; only its text changes.
6. **Every error message names the handle.**

**A post the server cannot read** (#350). The server reads a Mastodon thread
from the instance cookie's server with no token, so a followers-only or
direct post is a 404 there, and private replies are missing.

1. **Whose token.** The browser reads with the reader's token only when their
   active Mastodon account is on the server the page data came from
   (`readerClientFor` in `components/_shell.ts`). A status id means nothing on
   another server. The token and the private posts never reach Caribou's
   server.
2. **The post failed.** The server and the first client render show
   "Loading…", never an error the reader's token may undo. Then such a reader
   gets `<caribou-thread>` with no `initial`; when it cannot load the post
   either, it says so with a Retry. Anyone else gets a message with a link to
   the author's server.
   With no scripting, CSS (`noScriptText`) shows that message instead of
   "Loading…".
3. **The post loaded.** The same reader's client reads the context again
   (`ThreadStore.readAsReader`), and private replies join in their place. That
   is one request per page load; a revisit asks when the last read is older
   than `READER_READ_MS` or failed. If the read fails, the public thread stays.
   A kept thread with no page data (a private post, on Back or Forward) asks
   for the post again too (`ThreadStore.readAgain`): a post that is gone says
   so, and any other failure keeps the copy.
4. **Only the context failed.** The page data has `contextFailed`. The reader's
   client reads it; anyone else gets "Could not load the rest of this thread."
   with a Retry that reloads the page. The page cache does not keep such a page.

**Post addresses** (#356). A Mastodon id belongs to the server that made it,
and one post has another id on every server. A link holds both ids that
matter: `/@<name>@<host>/<id>?origin=<id on host>`.

1. **Making one** (`postPath`). `<id>` is the id on the server whose list the
   link is in. `origin` is the id in the post's `url` when that has Mastodon's
   shape (`https://<host>/@<name>/<digits>`) and is another id. A post by a
   local author gets its server in the address and needs no `origin`.
2. **Reading one** (`pageData`). The server asks the cookie's server for
   `<id>`, then the handle's server for `origin` (`<id>` when there is none).
   The first post by the right author wins. The second server is asked when
   the first has failed, or has not given the post in 1 s (`readPost` in
   `server/lib/read-post.ts`), so a home server that is down does not hold
   back the public copy. `origin` counts only when it is all digits.
3. **One rule for a handle** (`handleParts` in `components/_post-route.ts`),
   for a post and for a profile: a name, then at most one `@` and a host name.
   Anything else is a 404 page, and no server is asked.
4. **The right post** (`isPostBy`, same file) is by the whole account, name
   and host, and is not a boost. An id from another server can name some
   other post. A post must also have what a card needs (`isWholePost`). A
   reply that has not is left out. A context that is not two lists is
   `contextFailed`.
5. **The page belongs to the server that gave the post.** From the handle's
   server the shell has `source: 'path'`, so the cookie is not changed and the
   cards turn off actions for a reader whose account is elsewhere.
6. **Posts from another server stay in their page.** The shared status cache
   is keyed by id and holds the posts of the reader's server. A thread, a
   profile or a feed page from another server (`isElsewhere` in `components/_shell.ts`; any
   server, for a signed-out reader) keeps its posts in its own store
   (`elsewhere`), the page cache does not merge them, and their cards read no
   count, edit, filter or delete from the shared cache. "Older posts" of such
   a feed is a plain link. When the cookie's server changed since a kept page
   was read, the fresh page waits for the next visit.
7. **The reader's own copy wins.** When the cookie's server gave no post (or
   there is no cookie), a signed-in reader's client asks their server for
   `<id>` with their token. The public copy, or "Loading…", shows until then.
   A server that answered with some other post is not asked again.
8. **No copy.** The message, for a signed-in reader too, links to the post on the author's server when
   there is an `origin`, else to the author's page there. The link is made
   from the handle and the digits only.
9. A bare `/@<name>/<id>` is local to the cookie's server, as before. With no
   cookie it asks for a sign-in.

**A feed that needs a sign-in.** Some servers give `/local`, `/public` and tag
feeds only to a request with a token. Mastodon then answers 422 with "This
method requires an authenticated user".

1. A 422 to one of these feed reads, a 401 and a 403 make the page data `{ kind: 'refused', needsToken }`
   (`isFeedRefusal` in `server/lib/upstream-cache.ts`), and the server keeps
   the refusal for `REFUSAL_TTL_MS`. The server never reads the text of an
   error answer, so the feed reads are marked (`cachedFetch`, `feed`). A 422
   to any other read, as for a profile or a thread, is an error page.
   `needsToken` is true for the 422 only. A 401 or a 403 can also mean that
   the server blocks this one, so the page gives no sure reason, and the
   operator gets a log line (`feedRefusal` in `server/lib/page-error.ts`).
2. The server render and the first client render are the heading and
   "Loading…" (`components/_refused-feed.ts`). Without JavaScript a
   line that CSS shows (`scripting: none`) says that the feed needs a sign-in.
3. **A Mastodon account active:** the page renders `<caribou-timeline>` with
   no `initial`, so the browser reads the feed from the account's own server
   with its token. The shell gets that server as its `instance`. A failure
   there has the timeline's own Retry.
4. **Else** the message names the server and links to the sign-in page.
5. **The loading screen** of a forward from `/` stays until that timeline has
   something to show, or until no account can read the feed.

Retry on the error page of these feeds is a plain `<a>`: the router does
nothing for a link to the address it is already on.

**Links inside a post body** are the author's server HTML; never rewrite them.
`<caribou-status-card>` has one delegated click on `.status-content`: a plain
click on a mention that matches `status.mentions` opens `/@acct@host` in
Caribou. A plain click on a hashtag (`.hashtag` or `rel="tag"`, text `#name`)
whose name is in `status.tags` opens `/tags/<name>` (`tagPath` in
`components/_tag-path.ts`). Other links go to their real `href`. Every module that
calls DOMPurify installs `installPurifyHooks` from
`@beatzball/caribou-mastodon-client/sanitize-opts`, so the server and the client
output stay the same string.

**A hashtag page** is `pages/tags/[tag].ts`. The server reads the tag from the
reader's instance (the cookie) and paints the first page, like `/local`; the
name keeps its case. `parseTagParam` accepts exactly the names Mastodon's
`Tag::HASHTAG_NAME_RE` accepts, ported to JavaScript, and refuses the rest
before any request. Without an instance the server sends the sign-in
placeholder, and a signed-in reader then gets the timeline from their own
server after the first render. `<caribou-tag-header>` shows the Follow button
only after mount, for a signed-in reader. Follow state lives in `tagCache`
(`@beatzball/caribou-state`), keyed by account and by `normalizeTagName`, a
copy of Mastodon's `HashtagNormalizer` (NFKC, lowercase, its ASCII folding
table): `#Café`, `#cafe` and `#CAFE` are one tag, for the follow state, the
kept timeline and the match against `status.tags`. A read that fails with
anything but 404 leaves the state as it was, and no button shows while it is
unknown. A read that overlaps a write, or a result from an earlier account,
is dropped. Its title is `#tag · Caribou`, resolved by the shared route-title lifecycle
on the server and client.
`tests/e2e/tags-ssr.spec.ts` starts its own server with
`tests/e2e/fixtures/upstream-stub.mjs`, which answers the server's requests to
`example.social`, so the server-painted page and its hydration run in CI.

**Search** is `pages/search.ts` and `<caribou-search>`. The address is the
source of truth: `q` is the query, `type` the tab (`accounts`, the default,
`hashtags` or `statuses`; `components/_search-query.ts`). The server sends
only those two, so the server render and the first client render both say
"Searching…", and the element searches after mount. One request
(`GET /api/v2/search`, no `type`) fills all three tabs. Typing waits 300 ms,
then replaces the address; Enter, a tab and Back or Forward each make or
use their own history entry. Every search takes a number, and only the
newest one, under the same account (`ownerGeneration()`), may show its
answer. A signed-in reader searches their own server with the token, and a
pasted or deep-linked web address is asked with `resolve=true`: when the
answer names one post or one account, the page replaces the search entry
with that thread or profile. A reader who is not signed in searches the
instance from the cookie with no token (`searchPublic`). Mastodon then
answers people and hashtags, finds no posts, and refuses `resolve`
(401), so the Posts tab says to sign in. With no instance known, or a
server that refuses all tokenless search, the page shows the sign-in
placeholder. The right rail has a search box (a plain GET form, so it works
without JavaScript), and Search is in the nav rail, in More on a phone.

**Follower lists** are `/@<handle>/followers` and `/@<handle>/following`
(`<caribou-follow-list>`; the two counts on a profile open them). As for
search, the server sends only whose list it is and which server to ask, so
its render and the first client one say "Loading…", and the browser reads
the list:
1. A reader signed in on the account's network: through their own client,
   with a Follow button in each row. `/@me/…` is always this case.
2. Anyone else, a Mastodon account: from the server in the address, else the
   cookie's, with no token (`fetchFollowsPublic`). A server that refuses
   (401, 403) gives the sign-in placeholder.
3. Anyone else, a Bluesky account: from the public AppView
   (`signedOutFollows`). An account that asked not to be seen signed out is
   left out, and a note at the end says that some are.

"More people" loads the next page; nothing is added on its own. A Mastodon
account can hide its lists: its server then answers an empty page and still
sends the count, so an empty list with a count says "not available here",
never "No followers yet". A server knows only some followers of an account
from elsewhere; the end of that list says so and links to the account's own
server. The rows are the ones of the People tab (`_account-row.ts`).

**A content warning hides the post body.** When the shown post (the boosted
one, for a boost) has a `spoilerText`, the card renders the warning and a
Show more button, and `#status-body` stays empty until the reader opens it,
so its media and link card load nothing. Anything else that belongs to the
body goes inside that region, behind the same `bodyShown` check. Opened
posts are remembered per page session by source instance and id, and the
memory empties on an account change. Without JavaScript a post with a
content warning cannot be opened: the server sends the collapsed card and
no fallback. Read such a post on its home instance.

**A quoted post shows inside the post that quotes it.** Mastodon 4.5
puts it in `status.quote`; `<caribou-status-card>` mounts
`<caribou-status-quote>` in the post body, so the post's own content
warning hides the quote too. An accepted quote shows the quoted post's
author, text, a media summary (no media loads) and a link to its thread; a
plain click on the card opens the thread too. Every other state (pending,
rejected, revoked, deleted, unauthorized, blocked or muted author) and an
unknown one show a short note. After mount, a card on the reader's server
takes the quote from the cached copy of the post: the reader's copy
(`loadReaderView`) says whether they may see the quoted post, and a list
that keeps its own copy (a thread) never gets it. The cache decides which quote
to keep (below, "Which copy wins"). Hashtags and mentions in
the quoted text open in Caribou, as in a post (`components/_post-links.ts`).
The quoted post's own content warning,
the reader's filters, mutes and blocks, and a newer edit or a delete from
the status cache apply as on a card. A quote inside a quoted post (a
shallow quote, an id only) is a link to the quoted post, never a second
card. The status cache keeps the quoted post under its own id, and the
server sanitizes it with the post (`sanitizeStatus`). A post that only
links to another post, as on an older server, stays a link: making an
embed would mean a fetch per link and a guess at which links are posts.
Creating a quote is not built yet.

**Which copy wins.** A post can reach the status cache many times: the
server's page data (no token), the reader's own copy, an action's answer,
a boost of it, a quote of it. `mergeStatus` and `cacheStatus` in
`@beatzball/caribou-state` decide each field by one rule. Two places
hold what they decide:

- **The post's record** (`postRecords`, one per post id). Every copy of
  the post writes to it, wherever it came: alone, inside a boost, inside
  a quote. It holds what the reader's server says: `filtered`, the quote,
  and when a copy with a token last arrived (`tokenAt`, in arrival order).
  A copy with a token is one that has `filtered`; Mastodon sends it on
  every copy fetched with a token since 4.0, and quotes came in 4.5.
  Cards read it through `readerFiltered` and `readerQuote`, never by
  searching cached copies.
- **The cached copy** (`statusCache`), for everything else. "Known" below
  is the cached copy of the same post, alone or else inside a boost.

| field | kept in | the new copy wins unless |
|---|---|---|
| `filtered` | record | it has none (no token) |
| `quote` | record | a copy with a token has arrived and this one has none, or this quote is shallow (an id only) and names the accepted post the record carries in full |
| the quoted post | cache, under its own id | — it is cached only when the copy's own quote wins; a quote kept from the record is not cached again |
| edit fields (`EDIT_FIELDS`) | cache | the known copy has a newer `editedAt` |
| viewer state: the slots (`favourited` + `likeUri`, `reblogged` + `repostUri`, `bookmarked`) and `muted`, `pinned`, `replyDisabled`, `embeddingDisabled` | cache | it is not the reader's copy (page data, another account's); for a slot also: its write is out, the copy's fetch started before that write finished, or it disagrees with that write (flag or record ref) inside the network's lag window. A copy from another account never brings viewer state, cached or not. The rule is in the `@beatzball/caribou-state` README, "Viewer state" |
| counts beside a flag | cache | the reader's copy: never, but when its slot is kept the count moves by one to match the kept flag. Any other copy: the slot's write is out, or the cached flag is set and the new count is lower |
| `poll` | cache | the reader's vote is out; on a merge, the new copy has no `voted` (it keeps the known `voted`, `ownVotes`, and counts when they are higher) |

The reader flags stay in the cached copy: the reader's own actions write
them there (`mutations.ts`), and no reader-side decision reads them from
a boost. A store hands every copy it fetched to the cache with its source
(`readSource`, taken before the request); server page data has none and
counts as page data. An account change empties the records and drops every reader
flag (`forgetReaderFields`), so the next copy is taken.

**The reader's server filters hide or warn.** A status fetched with a
token carries `filtered`: every filter that matches it, whatever the
context. The card picks the ones for its `filter-context` attribute (home,
notifications, public, thread, account; empty, as on bookmarks, never
filters) in `components/_status-filter.ts`. Hide removes the card and its
row (`li:has(> caribou-status-card[hidden])`); warn shows "Hidden by filter:
<name>" and a Show button. A hide filter on the post a thread is about
warns instead. A server without filters v2 sends no `filtered`, and nothing
changes. Server-rendered data is fetched without a token, so it has none
either: the server render never filters and hydration holds. Once the page
runs with a session on the same server, the timeline, the profile and the
thread ask for the reader's copies of those posts (`loadReaderViewFrom` in
`components/_shell.ts`, `GET /api/v1/statuses?id[]=`, or one by one on an
older server). Until that answer is in, a signed-in reader does not see
those posts: a head script marks `<html>` before the first paint and its
style hides every card's post through the inherited
`--caribou-reader-veil` (`server/lib/reader-veil-head.ts`); the mark never
comes off by itself (after 15 s with no app it says why, with Reload). Once
the app runs, one rule holds: such a post stays covered until the reader's
check for it has settled (`readerChecks` in `@beatzball/caribou-state`), or
the reader chooses Show. The note says "Checking this post…" while the
check is out, and "Could not check this post…" with Retry after a failed
request or for a post the server left out; a Retry keeps the note. Each
check entry belongs to the request that made it, so a late answer from an
earlier account cannot uncover a post a newer check still holds. The server HTML is
the same for every reader, so hydration holds. Stores seed with
`mergeStatus`, so a reader's copy already cached keeps its `filtered`. A
post can be cached twice, alone and inside a boost; `readerFiltered(id)`
holds the newest `filtered` from either, and the card reads that.

**Mute and block change the relationship at once.** `setMute`,
`setBlock` and `toggleFollow` in `@beatzball/caribou-state` write the
relationship cache first, then ask the server. Writes to one account go
through one queue, in order, so an answer cannot overwrite a newer one, and
an Undo pressed before the mute has answered runs after it. A failed write
leaves the queue and the cache shows the rest. A muted or blocked
account's notifications leave the list too. A block, and anything else that
runs after a dialog, checks that the same account is still signed in. In every context but a profile, a card hides a post by an account
the reader mutes or blocks, or a boost by one; only a card on the reader's
own server reads the cache, since account ids are per server. The card
whose menu did it shows "You muted @x." with Undo instead, so focus has a
place. Block asks first (`confirmDialog` in
`components/caribou-confirm-dialog.ts`). `/settings/moderation` lists the
filters (read only, with a link to the server's own page), the muted and
the blocked accounts.

**Lists are private, so the server sends only the shell.** `/lists`
(`pages/lists/index.ts`) and `/lists/<id>` (`pages/lists/[id].ts`) render
the sign-in placeholder on the server, like `/home`, and the lists after
mount. A list's posts and even its title need the reader's token, so there
is no server-painted first page and no reading without JavaScript.
`parseListId` (`components/_list-path.ts`) refuses an id that is not
letters, digits, `-` or `_` before any request. The store is in
`@beatzball/caribou-state` (`lists.ts`): every entry is keyed by account,
writes change it at once and roll back with a toast, and an answer for an
earlier account is dropped (`ownerGeneration()`). A list timeline is
`<caribou-timeline kind="list" list=<id>>`, kept per list, and filtered in
the home context, as Mastodon does. New members come from a profile's menu
("Add to lists", `<caribou-list-picker>`); the server takes only accounts
the reader follows. The Members panel on the list and an unchecked box in
the picker remove them, with Undo in the toast (`toastRemoved` in
`components/_list-flows.ts`; `action: { label, run }` on a
`caribou:toast` event). Such a toast stays until it is used or dismissed,
and later toasts never push it out; a new toast always shows too, so with
several Undos up the stack can pass its limit of four. A read that crosses a write five
times in a row fails with Retry. Writes to one list or
one membership run in order; a read that crosses a write waits for it and
asks again, so it never undoes a change still on its way.
`/lists` is kept on an account switch; `/lists/<id>` is not (ids are per
account).

**Compose viewport rules (#282), for Mastodon and Bluesky.**

1. Below 768px, compose is a sheet at the visual viewport's top offset,
   with its height. It follows viewport resize and scroll while open;
   without `visualViewport`, it uses `dvh`. Safe-area padding keeps the
   controls clear of device insets.
2. The sheet body scrolls with `overscroll-behavior: contain`. The header
   with Cancel and the toolbar with Post stay visible above the keyboard.
   Wide screens keep the centered dialog.
3. Opening locks user scrolling on the document root, without fixing the
   body or changing the document scroll offset. Sticky desktop rails stay
   in place, scrollbar space is preserved, and the router keeps its reading
   position through Back and Forward. The native modal makes the background
   inert; root overscroll is disabled while the sheet body can still scroll.
   Post, Cancel, Escape, an account change, and navigation release the lock
   and restore that position and the previous page styles. Close and disconnect
   remove the viewport listeners.
4. The dialog keeps its accessible name and focus behavior. The server
   and first client render stay empty; viewport reads happen only on open.
5. Send and upload failures stay visible inside the open dialog in an alert
   live region. The draft and retry controls remain available. A new attempt
   clears the alert; a late failure from an older opening cannot replace the
   current opening's alert. On phones, the alert's height is bounded and its
   text can be scrolled with the keyboard. A long server message leaves room
   for the editor and keeps Post and Cancel above the keyboard. The page
   toast still receives the failure.
6. Reply, Quote, and New post compose events carry their invoking control.
   Closing returns focus there, including after an iPhone tap that did not
   focus the control. Shortcuts and callers without an invoker fall back to
   the captured active element.

**The reader edits and deletes their own posts.** On a post whose author
has the active account's id (an id, never a handle, so a same-named
account on another server is not the reader), the post menu has Edit,
Delete and Delete & redraft instead of Mute and Block. Like every menu,
it shows only after the first render. Edit asks for the post as the
server has it now and for its source text, then opens
`<caribou-compose-dialog>` in edit mode (`caribou:compose` with `edit`).
An edit is not kept as a draft. Its visibility cannot change (Mastodon
does not allow it). Its media stays as it is and is sent back with the
edit, from the newest copy the page knows, since Mastodon drops any
attachment an edit leaves out. A post with a poll cannot be edited:
Mastodon removes a poll an edit leaves out, and starts one it sends again,
with no votes. `editOwnStatus` (`@beatzball/caribou-state`) writes
the new copy to the status cache, in place and inside every boost. A list
that keeps its own copies (a thread, notifications) shows it because the
card takes a newer edit from the cache (`editedAt`); its links follow
that copy too. No write to the cache lets an older copy undo an edit
(`cacheStatus` and `mergeStatus` both keep the newest edit, alone or
inside a boost), so a fetch that answers after the edit, or a late answer
to an earlier edit, changes nothing. A failed edit leaves the dialog open with
the text. Delete asks first (`confirmDialog`). `deleteOwnStatus` takes
the post and its boosts out of the cache at once and marks the id in
`deletedStatusIds`. A card whose post is marked hides; the thread's main
post says "You deleted this post." instead. Focus goes to the next post
in the list (or the one before). A failed delete puts it all back with a
toast. An account change drops the marks and every cached copy of a
deleted post with them. Delete & redraft opens a new post filled from the
server's answer (`text`, content warning, visibility, sensitive,
language, reply, media), kept as a draft, and with the post it replied
to when the page has it. The deleted post is nowhere else, so the redraft
is stored at once. An unsent draft already in its slot is never
overwritten: the redraft then goes in its own `redraft:<key>` slot
(`findRedraftSlot`), the dialog says so, and the next new post opens it
first, then the other draft. Esc, Cancel, a reload or an account switch
loses neither. An edited post shows "edited"
after its time: plain text in the server render, a button after mount
for a reader on the same server. It opens `<caribou-status-history>`
with every version, newest first, each sanitized like a post. A result
that lands after an account change is dropped.

**A poll is `<caribou-status-poll>`**, mounted by the card inside the
body region, so a content warning hides it too. The server and the first
client render show the results: shares, bars, the voters, and the end time
as a date. Option titles are plain text. After mount the end time counts
down, and for a reader who can act on the post (signed in, on its server)
an open poll they have not voted on shows radio buttons, or checkboxes for
several choices, and Vote. `votePoll` (`@beatzball/caribou-state`) writes
the vote at once to the post and to every boost of it, then the server's
poll; a failure puts the poll back, toasts, and reads the poll again. A
result from an earlier account writes nothing. The poll is read from the
status cache, so every card of the post agrees. `voted` and `ownVotes` are
the reader's: `mergeStatus` keeps them over a copy without a token, and an
account change drops them. Hidden totals show no shares until the end. The
compose dialog has a poll builder (not in an edit): options up to the
server's `configuration.polls` limit, a duration inside its range, several
choices, hidden totals. A poll and media exclude each other, as on
Mastodon, and a poll needs text. `tests/e2e/polls-ssr.spec.ts` paints polls
from the stub upstream and hydrates them in CI.

**Bookmarks page by a cursor, not a status id.** Mastodon orders
`/api/v1/bookmarks` by bookmark id and names the next page only in the Link
header. The client returns it as the page's `nextCursor`, and the timeline
store keeps it and sends it back as `cursor`. Every page carries a
`nextCursor`, profiles included, and the stores treat it as opaque: the
server hands the first one to the client with the page data, and the
"Older posts" link carries it as `?max_id=`. On `/bookmarks` that is the
bookmark id from the Link header, not a status id; the page does not read
`?max_id=`, so the link only has to be correct, not followed. It lives in the store, not the
client: `activeClient` is a new client whenever `users` changes. The browser can
read the header because Mastodon sends `Access-Control-Expose-Headers: Link`;
an e2e mock must send it too (`tests/e2e/bookmarks.spec.ts`).

**A page the reader comes back to paints at once.** On an SPA navigation the
router swaps a page in only when its `onBeforeEnter` returns. A page that opts
in hands that hook to `enterWithCache` (`components/_page-cache.ts`): a page
seen before renders its last page data at once and fetches fresh data in the
background. `<caribou-timeline>` keeps its store in a keep-alive
(`createKeepAlive` in `@beatzball/caribou-state`), so the list is there in the
first frame; newer posts go to the new-posts banner, and the list does not
move. When more came in than one check reads, the banner says "Many new posts"
and applying it replaces the list. Snapshot statuses are read back through `statusCache`. A page older than
five minutes (`STALE_MS`) still paints at once, and `<caribou-update-notice>`
(one live region on `body`, outside every page, so its text change is
announced) shows "Updating…" until the refresh ends. Both caches drop everything when the
active account changes. A full page load never reads them, so the hydration
rule holds; it fills them, so the first move away and back is instant too.
Threads keep their store too, so a revisit shows replies in the order the
reader last saw. A reply the reader sends from an open thread goes last too
(`caribou:posted`, `ThreadStore.addOwn`), and a refetch from before it was
sent does not take it away. A thread store with a failed request is not kept: a revisit
loads again. On an account change the caches empty, late results are
dropped (`ownerGeneration()`), and cached posts lose the reader's flags.
Home, Local, Public, profiles and threads opt in. Another page opts in with
its own `onBeforeEnter` override and, for a list, its own `createKeepAlive`.
`tests/e2e/page-cache.spec.ts` and `page-cache.mobile.spec.ts` hold the
requests and check the cached paint, the banner and the restored scroll.

**Home ends** (#473; `components/_home-visit.ts`). Home stops where the
reader's last visit began. The other timelines have no end.

1. **The place** is in the account's prefs, in this browser (`packages/state`
   README, "The place on Home"). It moves to the top post as soon as Home
   shows it, so the next visit counts from there and the number does not grow
   from visit to visit. When it is not clear if a post is above the end, it is.
2. **One visit has one end.** A reload within 30 minutes goes on with the same
   visit; a later one is a new visit. `HomeVisit` lives as long as the
   timeline's store, so Back shows the same page. The end moves when the
   reader presses "Start from today", or applies new posts: up to the top
   before them, if the end was on the screen or the visit is older than 30
   minutes. Else the posts not read yet stay above it.
3. **`<caribou-feed-size>`**, on top, says how many posts there are, from how
   many people, and about how long they take to read. The numbers are real:
   posts that a filter hides do not count, a Bluesky thread counts once, and
   until the end is found it says "At least". To find it, Home reads up to
   `HOME_LIMIT` (400) posts ahead in the background (`readAhead`). They wait
   in the store and older pages come from there, so no post is asked for
   twice. The line holds the room of its longest text while it counts, so
   nothing under it moves.
   Once the reader goes past posts it says what is left: "8 of 20 posts left"
   (`leftText`), in both orders. A post is read when its row went out at the
   top of the window by the reader's own scroll, and all are when the end is on
   the screen (`mark`). A scroll that the browser or the router makes, and
   posts that come in above the window, do not count. Neither do the posts
   that a jump on the trail skips, except oldest first: the place skips them too. `HomeVisit.see` keeps
   what was read with the place, as ranges, for a reload in the same visit. No
   row goes away, and the line keeps the height of the whole number.
4. **`<caribou-feed-end>`** is the last row. What is under it waits behind
   "Show older posts", and nothing older loads until then.
5. **"Start from today"** puts the end at midnight. It shows on a first visit
   and when some of the new posts are from before today. A first visit has no
   end. The visit after it shows a line where the first one began, and all
   older posts under it: nobody read down to there yet. The visit after that
   one has an end. The place of another day's "Start from today" is a place
   like any other: the button is there again.
6. **Off** (Settings, Timeline; `homeEnds: false` in the prefs): there is no
   `HomeVisit`, so no line, no end and no read-ahead. The stored place stays.
7. **"Oldest first"** (#508; `homeOldest` in the prefs, off by default) turns
   the posts above the end around: Home starts where the reader left off and
   goes to the newest post, then comes the end.
   - It needs the end, so the list waits ("Finding where you left off…"). When
     the end is not in 400 posts, the list starts at the oldest post that was
     read ahead and says so (`cut`); what is older is behind "Show older
     posts". When older posts cannot be loaded, the newest come first, and Home
     says why. The order never changes by itself while a list is on the screen.
   - It shows `OLDEST_STEP` rows at a time and adds more at the bottom.
   - Here the place is where the reader stopped, not the last visit. It moves
     with the reader (`mark`): a row that went out at the top
     of the window is read, and all are when the end is on the screen. The next
     load starts after the place, also within the 30 minutes of point 2.
   - After a jump on the trail, the place is the post just before the one the
     reader landed on. The end counts again when the reader scrolls or presses
     a key.
   - New posts wait behind the button after the end, and then follow the last
     post. No row goes or moves for them, so a Bluesky thread can have two rows
     until the next load. Older posts are still behind "Show older posts".

**Quiet hours** (#494; `components/_quiet-gaps.ts`). On Home, lists, Local and
Public, a line between two posts says "No posts here for 4 hours 7 minutes"
when that is 3 hours or more. It does not say that nobody posted: the server
can leave out replies or reposts that the reader turned off.

1. It is about the list on the page. The time is between the oldest post above
   and the newest post under the line, so a post that is out of its time never
   makes a false line. A post that the page does not draw (a filter, an older
   post of a Bluesky thread) counts as a post.
2. It is never where the list has a hole. New posts that do not join the list
   replace it, and older pages always join.
3. It is a length of time and reads no clock, so the server render and the
   first client render are equal, and it shows without JavaScript.
4. There is none beside the end of Home, which already parts the posts.

**The trail** (#500; `components/caribou-trail.ts`, `_trail.ts`). At the left of
Home, a line of hoof prints shows when the posts above the end were made. One
print is one post. With more than 45, or more than the window has room for,
one print is an hour. It is more hours when that does not fit, and 30, 15 or
5 minutes in a busy hour.

1. It is an extra. It shows only when the end is found (so it never grows while
   someone reads), there are 2 posts or more, and there is room between the
   navigation and the timeline. Its code loads after a paint with the posts,
   and not on a phone.
2. It is one slider: click, drag, the arrow keys, Page Up and Down, Home and
   End go to a print. Enter puts focus on the post.
3. The posts that Home has read ahead are in it. Going to one puts it in the
   list first (`reach`).
4. It only shows where the reader is. A jump marks no post as read when the
   newest are first: the place on Home then moves only at the end.
5. The slider never says more than the page. A post whose card hid itself has
   no print. An author that a cover keeps back is "Post 4 of 29" and the time.

**Server-only code stays out of the client bundle.** A page's `pageData`
fetcher runs only on the server; reach heavy server modules (the jsdom-backed
sanitizer) through a dynamic `import()` inside it.

**Background updates announce their state.**

1. A timeline keeps a polite status region mounted at zero new posts. A
   changed count announces availability (or “Many new posts” for a gap),
   separately from the apply button, without moving focus. An unchanged
   message does not update the region.
2. Notifications mount an empty polite status region alongside the visible
   loading notice, then publish loading after mount. The same region announces
   filter loading and the visible empty result, including empty pages with an
   older cursor, while focus stays on the chosen filter. Errors keep their
   alerts. Load older suppresses terminal live text before its request
   completes and announces the end by focusing its end notice.
3. Route changes use the router's existing polite region once per
   transition. Its document-title fallback can name nested or headingless
   pages when descriptive titles are set before the router reveals them;
   do not add a second route announcer.

**Notifications poll once for the whole app.** `app-main.ts` calls
`startUnreadNotifications()`; it follows the active session and keeps
`unreadNotificationCount` (from `@beatzball/caribou-state`) current. The nav
rail only reads that signal. Do not start a poll from a component inside a
page: every page has its own rail, and a page swap mounts two. The rail shows
the count only after its first update, because the server always renders 0.
The seen marker is `lastSeenNotificationId` in `caribou.prefs.<userKey>`; only
the unfiltered list on `/notifications` moves it, and only to a row that is on
screen in a visible tab and a page the router has shown, for the session the list was loaded for.

**Notifications are grouped.** The list asks `GET /api/v2/notifications`
(Mastodon 4.3+) with `grouped_types[]` favourite, reblog and follow. A 404
means an older server: the list asks `/api/v1/notifications` and groups
the rows itself (`groupNotifications` in `@beatzball/caribou-state`: the
same type on the same post, or a follow, on the same UTC day), and
remembers that for the account until the page reloads. Older and newer
pages join the group they continue. A muted or blocked account leaves its
group; a group with nobody left goes. The e2e fixture answers the grouped
endpoint with 404, so a spec that mocks `/api/v1/notifications` keeps
working; `tests/e2e/notifications-grouped.spec.ts` serves the grouped one.

**Bluesky notifications** (#191) are grouped on the client, ordered by
`indexedAt`, and the badge is the server's count (`getUnreadCount`). The
list sends `updateSeen` at the moment a Mastodon list moves its marker, once
per new notification. The rules are in `packages/state/README.md`
("Notifications") and `packages/bluesky-client/README.md`
("Notifications"). Likes and reposts say "liked" and "reposted". A list
whose first page is empty with a cursor says "Nothing to show here yet.
Older notifications may follow." with "Load older", not "No notifications
yet": only a null cursor ends a list. When a "Load older" click ends the
list, focus moves to the end notice ("No notifications yet." or "No older
notifications."), not to the body, but only when focus is still on "Load
older" (or fell to the body) after the answer and the render: a reader who
moved on keeps their focus. This end notice is for Mastodon lists too.
Retry starts over and drops it. The notices go by the rows left after
mutes, blocks and filters. Each Bluesky author gets the reader's decision
(spec 7.4), and only once it is settled for that reader, as on the card
and the profile header (`blueskyDecisionSettled`); until then the author
is "Someone (checking your moderation settings)" with a blurred face.
Settled: `contentList` filter → the author leaves the row (a row with
nobody left goes, as for a mute); `contentList` blur → "Someone (Content
warning: …)" with no link and a blurred face; `avatar` blur → a blurred
face. An author with no decision is covered (fail closed). A mention's post
is moderated by its card, as everywhere.
`tests/e2e/bluesky-notifications.spec.ts` runs it against the fixture PDS.

**The changelog is part of the build.** `scripts/write-changelog.mjs`
(in `pnpm build-meta`) copies `CHANGELOG.md` into
`server/changelog.generated.ts`. `pages/changelog.ts` reads it in `pageData`
through a dynamic import, so the browser never downloads the text (Vite
still writes it as an unreferenced chunk under `dist/client/assets`, as with
the sanitizer); `server/lib/changelog.ts` parses it into plain data that Lit
renders as text. Nothing from the file is used as HTML. The unread dot is
`<caribou-changelog-dot>`: put one inside the item's `.icon-wrap` (the dot)
and one with `text` after the label (", new version" for a screen reader).
In the nav rail, `dot: true` on an item does both, and on a `more` item the
phone's More trigger gets them too. It is on Settings; the About section
of `/settings` (`caribou-settings-about.ts`) and the nav rail's footer link to
`/changelog`. The marker is
`lastSeenChangelogVersion` in `caribou.prefs.<userKey>`
(`components/_changelog-seen.ts`); `app-main.ts` starts it once.

**Keyboard shortcuts** live in `components/_shortcuts.ts`: one `keydown`
listener on the window, started from `app-main.ts`. A post is a
`<caribou-status-card>` in the page; `j` and `k` focus its `<li>` (or the
card where there is none), so any list of cards gets them with no code of
its own. The item gets `tabindex="-1"`, `data-caribou-post` and an
`aria-label` (the notification line without its buttons or list of who,
the author, the warning or the start of the text, the time) when it takes
focus. The name goes when focus leaves the post and is made again when it
comes back; `tabindex` stays, so a dialog can give focus back. That is after hydration,
so the server render does not change. Its focus ring is a sheet adopted into the
list's shadow root. `f`, `b`, `r` and `o` click the card's own controls and
permalink, so signed-out and soft-disabled rules hold. No key fires while
the reader types (an input, a textarea, a select, contenteditable, IME
composition), with Ctrl, Meta or Alt, while any dialog or popover is open
(a menu, its `data-open` fallback, an ALT description; focus need not be
in it),
after an earlier listener used it (`defaultPrevented`: Vimium's own keys
win), or with `shortcuts: false` in the account's prefs (`shortcutsOf`).
Letters are the letter the layout types, so Caps Lock and Dvorak work; a
layout with no Latin letters uses the key's place (`event.code`).
`?` opens `<caribou-shortcuts-help>`, whose list is `SHORTCUT_GROUPS`; add a
shortcut there and in `onKey` together. `n` belongs here too: it sends
`caribou:compose`, which the compose dialog answers.

**Bluesky is on for everyone (#169).** The browser has no Bluesky flag. The
landing page has one sign-in field for both networks ("Signing in"). The atproto libraries load in three cases
only: a Bluesky account restores, a reader starts a Bluesky sign-in, or a
public Bluesky page is deferred because the AppView rate limited the server
(#187; the browser then loads the moderation code itself). A Mastodon page
never loads them.
The server has a kill switch: `BLUESKY_SSR` set to `0`, `false`, `off` or
`no` (any case) stops it from rendering Bluesky routes (README, "Bluesky
SSR"). Any other value, or none, leaves it on. The server logs which it is
once at start.
`components/_bluesky.ts` is the only door to the atproto libraries (`loadBluesky()`, a dynamic `import()`); they build into the `bsky` chunk group in `vite.config.ts`, which a Mastodon page never requests (`packages/bluesky-client/README.md`).

### Bluesky views (#184)

Phase 2b: client render only. Every rule here applies only to a Bluesky
post or account (one with a `bluesky` field) or to a Bluesky client. A
Mastodon post, account or client renders as before.

**Home, profile and thread.**

- Home for a Bluesky account is the Following feed: `<caribou-timeline
  kind="home">` with the Bluesky client. It polls every 30 s like Mastodon.
  The store keeps feed order (`timelineOrder()` is `null`). When a catch-up
  does not meet the top post (`gap`), the banner says "Many new posts", and
  applying it replaces the list.
- **Home shows threads as slices** (#275), as bsky.app's Following feed
  does. Which entries come in (the reader's feed prefs) is the
  `bluesky-client` README, "Home: feed prefs and reply context". The
  timeline then draws them:
  1. A reply with `bluesky.replyContext` is one slice, one `<li>`: the
     root (when there is one), a "…" marker when posts are skipped, the
     parent, then the reply. Oldest at the top, so it reads in order.
  2. Each post in a slice is a full `<caribou-status-card>`, with its own
     article, name, moderation covers, actions and time link (to its own
     thread). The cards above the reply get `joined`: a line runs from
     the avatar down to the next card, and there is no rule between them.
  3. A context card that a filter, mute or block hides takes only its own
     place; the reply still shows. A hidden reply hides the whole slice.
     A slice with context keeps its `<li>` (the list stays a list) and
     wraps its cards in `<div role="group" aria-label="Thread">`, so a
     screen reader hears that its articles belong together. The row-hiding
     CSS looks through that group for the reply.
  4. **One slice per thread.** A slice's thread is its root's URI (a plain
     post is its own root). Over the whole list, every page together, only
     the first (newest) entry of a thread shows; a later one, on this page
     or an older one, is not drawn. A repost is never part of a thread: it
     is its own slice.
  5. The key of a slice is the reply's id, so a poll leaves the cards
     alone. When a newer entry of a thread comes in, it waits in the
     banner (which counts entries, not slices); on Apply it takes the top,
     and the older slice goes.
  6. A slice keeps its context while it is shown. Another read of the same
     post with no context (its thread, a profile, the parent of a newer
     reply) does not take it away (`packages/state` README).
  7. After a delete, focus goes to the next shown card in reading order,
     else to the one before. A hidden card, and every card of a hidden
     slice, is skipped. Deleting a context card may move focus inside its
     slice. Deleting the reply takes the whole slice away, so focus goes to
     a card in another slice.
  8. The thread line sits on the avatar's centre. The card and the timeline
     read the avatar size and padding from `components/_card-geometry.ts`.
     The line runs on, dotted, through the "…" marker.
  Home only, Bluesky only: a Mastodon post has no `bluesky` field, and is
  keyed by its id as before. Home for Bluesky renders on the client only,
  so the server render is not touched.
- Profile tabs are posts, replies and media (`getAuthorFeed` filters, in the
  client). The thread is `getPostThread`.
- The profile and thread pages render on the server as today. After
  hydration, with a Bluesky account active, a Bluesky route
  (`/@did:…`, or `/@name` with a dot and no second `@`, spec 8.4) swaps in
  a client-rendered `<caribou-profile>` or `<caribou-thread>`. `/@me` looks
  the account up by its DID. Server rendering is in "Bluesky SSR" below.
- **The thread's id is always `at://<did>/app.bsky.feed.post/<rkey>`**
  (#271). The AppView answers `getPosts` with a 500 for a handle in the
  URI (it accepts one in `getPostThread`). Likes, reposts, caches and the
  act-as dialog key on this id, so it is the form a timeline uses. The
  page finds the DID in this order:
  1. the server's thread loaded: use its focused post's id;
  2. else the route is a DID: use it;
  3. else the reader's own client looks the handle up (`lookupAccount`).
     While it runs, the page shows the loading shell (`role="status"`),
     never the server's error or sign-in message. The thread renders only
     after that. If the lookup fails, the page says it could not load the
     post. A late answer is dropped once the reader has left the page or no
     Bluesky account is active.
- **A kept thread belongs to one reader** (#273). `<caribou-thread>` keeps
  the stores of the last threads seen, for a revisit. A Bluesky copy's
  decision is made for one reader (`viewerOf`), so a Bluesky thread's store
  is kept per reader (`threadStoreKey`):
  1. a store seeded with page data is kept under the reader its copies were
     read for (the server's: none);
  2. a store the element reads itself is kept under the active Bluesky
     reader;
  3. so the signed-in thread that replaces the server's (same DID id) never
     gets the server's signed-out copies. It reads the thread for the reader.
  A seed that mixes the reader's copies with signed-out ones (a cached page
  with a post the reader saw on Home) counts as signed out.
  A store read with no Bluesky reader (a Mastodon thread, or signed out) is
  kept by its id, as before.

**Nav.** With a Bluesky account active the rail hides Local and Public (by
`capabilities`). Search shows for Bluesky ("Bluesky search and hashtag
page" below), and Lists show for both networks (#195).

**A list that is empty but not ended.** A list ends only on a null cursor
(`packages/state` README). A page can be empty with more behind it (five
pages of unavailable bookmarks; a page where no post could be mapped). So
the timeline and the profile render the "Older posts" anchor while the list
is empty and has a cursor, and the empty notice only at the real end. With a
client, the anchor loads the next page in place until a post arrives or the
list ends. The server and the first client render agree: both read the
cursor. A page that fails shows its error and a Retry in the anchor's place,
in both. On a profile's older page (`?max_id=`), empty reads "No older
posts.", since the account can have newer ones.

**Moderation on the card** (spec 7.4, `packages/bluesky-client` README).
The card reads the newest copy's `bluesky.moderation` (status cache first,
so a refetch after Retry shows). The surface is `contentView` on the focused
post of a thread and `contentList` everywhere else.

| what | rule |
|---|---|
| `contentList.filter` | The card is hidden, like a filter's `hide`. Never on the focused post. |
| surface `blur` | The post is covered: "Content warning: <reason names>". A Show button unless `noOverride`. |
| a fail-closed reason (labeler unavailable, unknown label, moderation failed) | The cover also offers Retry: it fires `caribou:bluesky-moderation-retry` (the session glue reloads definitions) and refetches the post through the active Bluesky client. |
| `contentMedia.blur` | `caribou-status-media` gets `sensitive`; `contentMedia.noOverride` sets its `no-override`. The link card, the video card and `bluesky.recordCard` lose their image (the video does not play, "Bluesky video"), and one line says "Media hidden by a content label", with Show unless `noOverride`. |
| `avatar.blur` (the post's result) | The author's avatar is blurred. |
| a quoted post | The same rules with its own `bluesky.moderation`, inside the quote card: filter and blur cover the quote with its reasons; Show unless `noOverride`; the avatar blurs. |
| profile header | `avatar` and `banner` from the account's `bluesky.moderation`. A Bluesky account with no result yet is blurred (fail closed). |

**Covers compose; the strictest wins.** What a reader sees of a Bluesky
post, quote or profile is the strictest of every cover that applies: the
label cover (from the current reader's decision), the relationship cover
(mute or block), the filter verdict, and the veil. A Show on one cover
never lifts another: the covers nest, each with its own Show, outermost
first. A `noOverride` cover (a label that forbids it, the veil, a decision
Caribou cannot read) has no Show at all, and nothing under it renders.

**A decision belongs to one reader.** Each copy records whose decision it
carries (`bluesky.viewerOf` on a post; the reader that looked up a profile,
the header's `.viewerOf` property, which `<caribou-profile>` sets). The current reader is the active Bluesky
account, or none. A decision made for another reader, or for no reader
when one is active, is never reused: the item is covered ("Checking this
post against your moderation settings…", no Show, Retry) until a copy for
the current reader arrives. Retry fetches as the reader, so with no
Bluesky reader a cover has no Retry. With no Bluesky reader (signed out, or a
Mastodon account active), an author with a `!no-unauthenticated` self-label
is never shown: the notice "This account asked to be seen only by
signed-in readers." takes the post's, quote's or profile's place, whatever
decision the copy carries. A Bluesky post or account with no `moderation`
is covered too (fail closed).

**Every surface.** The card, the quote card and the profile header each
ask `blueskyDecisionSettled` (`components/_bluesky-moderation.ts`) about
their own newest decision: made for the current reader, and the reader
veil settled for it (every subscribed labeler covered). Until it says so,
the surface is covered, locked, with Retry; a new labeler subscription
covers it again. The check reads the reader and check signals on every call,
whatever its inputs, so an effect that first ran with no decision or
another reader's still follows later changes. The quote card reads the quoted post's newest copy from
the status cache, as the outer card does, and gets the same rules. The
profile header covers the display name, handle and bio under
`profileView` (and blurs the avatar and banner by their own contexts); its
Retry fetches the account again through the reader. A successful Retry
moves focus to what it revealed. The card's `labeled` class names the
cover the reader is at (the first one not lifted).

**The reader veil for Bluesky cards.** With a Bluesky account active, a
Bluesky card shows its post only when `blueskyCheckSettled(post, reader)`
says so. Until then it is covered with "Checking this post against your
moderation settings…" and a Retry, and never a Show button. The check is
in `./moderation`, so `_bluesky.ts` loads it lazily, the first time a
Bluesky account is active; until it loads, the card is covered. The reader
(prefs and label definitions) comes from `setBlueskyReader()`, which the
session glue (`components/_bluesky-session.ts`) calls when the active
Bluesky client restores; a reader for another account counts as none. A
cover's Retry fires `caribou:bluesky-moderation-retry`: the glue loads the
prefs and definitions again (one load at a time), sets the reader, and the
active client's calls wait for that load, so the card's refetch is judged
with the new definitions. A failed load leaves the reader as it was.
With a Mastodon account active, or none, a Bluesky card settles at once.

### Bluesky video (#198)

A Bluesky video (`app.bsky.embed.video`) plays in the card, in
`<caribou-bluesky-video>` (`components/caribou-bluesky-video.ts`). The
stream is HLS: a `.m3u8` playlist on `video.bsky.app`. The rules:

1. **The thumbnail stays until the reader presses play.** Nothing plays by
   itself, and nothing loads before the press: no playlist, no `hls.js`.
   So reduced motion is kept: there is no motion the reader did not ask for.
2. **The thumbnail is a link to the post on bsky.app.** The server renders
   it, and the first client render equals it (the hydration rule). Without
   JavaScript, or with a modifier click, the link opens bsky.app. A plain
   click plays the video in place. The control plays, so Space plays too,
   as on a button (Enter already fires the click).
3. **Native HLS plays first (#279).** A browser that answers
   `canPlayType('application/vnd.apple.mpegurl')` gets the playlist as its
   `src`, even with Media Source Extensions (MSE). The press mounts and
   focuses the player and calls `play()` synchronously, before any await
   or import. This keeps Safari's first audible press and leaves native
   remote playback available for AirPlay and Chromecast.
4. **`hls.js` is the fallback.** With no native HLS, use `hls.js` when MSE
   (`MediaSource` or `ManagedMediaSource`) is available. If native playback
   errors, switch to `hls.js` once: Vivaldi on macOS (#277) can answer
   "maybe" and still fail natively. Duplicate errors during its load do
   not retry again. Keep the same player and focus; leaving cancels the
   load. A browser with neither player gets the error of rule 6. `hls.js`
   is a dynamic `import()` in its own chunk, loaded only when needed after
   the press; a working native player never loads it.
5. **The embed's size holds the box.** The box uses the embed's
   `aspectRatio` (16:9 without one), before and after the press, so the
   page does not jump. A very tall video is capped like an image. A
   thumbnail the mapper rejected leaves the alt text (or "Video") in the
   box, not an empty box.
6. **A stream that fails says so.** After the fallbacks in rule 4, a fatal
   `hls.js` error, a `<video>` error or an unavailable player shows
   "This video could not play." with a link "Watch on bsky.app". The
   thumbnail stays under it.
7. **The alt text is shown and read.** It is the video's accessible name
   (`Play video: <alt>`, then the `<video>` label), and an ALT badge shows it,
   as on images. With no alt text the names are "Play video" and "Video".
8. **Leaving the DOM stops it.** When the card leaves the DOM, the `hls.js`
   instance is destroyed and the `<video>` source is removed. Back in the
   DOM, the thumbnail shows again. Only another video stops it: a fresh
   copy of the same post (a new object with the same playlist and link,
   as a timeline poll gives) keeps playing.
9. **Moderation covers it.** A media label that hides media (`contentMedia`
   blur) shows the plain video card with no image, as before; the player
   renders only when the media is shown. A covered video has the notice
   and Show (unless `noOverride`) even with no thumbnail. The reader veil and every other
   cover hide the whole post, player included. Leaving that state is rule 8.
10. **A quote with video (`recordWithMedia`) plays the same way.** The video
    is the outer post's media; the quote card shows under it.
11. **Mastodon does not change.** Only a Bluesky post's video card with a
    playlist becomes the player. A video card with no playlist keeps the
    play mark that links to bsky.app.
12. **Focus follows the reader.** The press puts the `<video>` in the
    poster's place and focuses it at once, before any download. Nothing
    focuses it later. On an error, focus moves to the "Watch on bsky.app"
    link only when it was on the player; focus the reader moved elsewhere
    stays where it is.

**Tests.** `tests/e2e/bluesky-video.spec.ts` plays a tiny HLS stream from
`tests/e2e/fixtures/hls/` (about 4 KB; `make.sh` there makes it again) and
checks that the playback position moves, natively with MSE available and
with `hls.js`. The native path loads no hls.js chunk, and unit tests check
that click and Space call `play()` before the press handler returns.
The native tests use the audible fixture in `fixtures/hls/audible/` (a
two-second 440 Hz tone) and verify unmuted playback after one press. The
suite also makes Chromium answer "maybe" with a native player that fails,
as Vivaldi does (#277), and the stream still plays. `tests/e2e/bluesky-ssr.spec.ts` checks both paths on a signed-out
direct load, including Safari/WebKit. Its "a server-painted video" tests
also check that the server's poster hydrates in place, equals the client's
render, and plays by keyboard.

**CSP.** The page policy ("Security headers") allows `media-src https: blob:`
(the `hls.js` player gives the `<video>` a `blob:` source), `worker-src blob:`
(`hls.js` starts its worker from a `blob:` URL), and `connect-src https:` for
the playlist and its segments.
The sign-in complete page's CSP is not touched: it shows no video.

### Bluesky lists (#195)

`/lists`, `/lists/<id>`, the list header and the profile's "Add to lists"
are the Mastodon screens, run with the Bluesky client (bluesky-client
README, "Lists"; state README, "Lists"). Client only: the lists are the
reader's, read with their session. A Mastodon account sees no change.

- **The public note.** With a Bluesky account active, the New list and
  Edit list dialogs say: "Bluesky lists are public. Anyone can see the
  list's name and who is in it." The text is tied to the title field
  (`aria-describedby`). `/lists` says it too when there are no lists yet.
- **Fields.** Bluesky has no replies policy and no "Hide these posts from
  Home": the dialog shows the title only. The title takes at most 64
  UTF-8 bytes (the lexicon); a longer one shows "This title is too long
  for Bluesky." and nothing is sent.
- **Members need not be followed.** The list picker does not say "Only
  accounts you follow can be added to a list." for a Bluesky account, and
  the empty Members panel says "Open a profile and choose Add to lists."
- **Member rows are moderated, and follow the reader veil.** A Bluesky
  member row shows the avatar only when its `avatar` context does not
  blur, and the display name only when its `profileList` context neither
  filters nor blurs; otherwise the row shows the handle and "Content
  warning". Both also need the decision settled for the current reader
  (`blueskyDecisionSettled`, the profile header's rule: made for this
  reader, definitions loaded, every subscribed labeler covered). The
  header follows the reader and definition signals, so a new labeler or a
  definitions reload covers the rows again. A member with no decision (one
  the AppView did not return) is covered too (fail closed). The handle and
  Remove always show, so any member can be removed.
- **Words.** The Delete confirm for a Bluesky list does not say the
  accounts "stay followed" (members need not be followed). The signed-out
  placeholders on `/lists` and `/lists/<id>` name no network.
- **Too large.** A list read the client refuses (L1) shows its message
  ("This list is too large to show here. Use bsky.app.") with Retry.
- **A dropped cache loads again.** When a re-read fails after a write
  whose outcome is unknown, the state drops that cache. An open Members
  panel or list picker then reads it again (or shows Retry); it never
  keeps old rows, and never stays on "Loading".
- **The list feed** is `<caribou-timeline kind="list">`: the cards apply
  moderation and the reader veil as on Home.
- **Writes** follow the state rules: shown at once, rolled back with a
  toast, never sent for another account. An unknown outcome reads the
  lists again (state README).

**A gone labeler (#238).** A labeler in the reader's prefs that
`getServices` has no view for keeps every Bluesky card covered (bluesky
README, "A gone labeler"). After two misses in a row (the first load plus
a Retry or a recheck), `<caribou-gone-labelers>`, in the app shell, shows
one notice per gone labeler: "A labeler in your Bluesky moderation
settings is gone: <DID>. Bluesky posts stay covered until you remove it."
with a "Remove" button, named "Remove labeler <DID>". The button asks
first (`confirmDialog`, "Remove labeler?"). Only a yes sends the write,
and one click sends it once. While it runs the button is busy.

- **One account.** The busy and failed state belong to the account that
  started the removal, by an operation token. Every owner change (A to B,
  and B back to A) makes the earlier tokens stale, so an earlier answer or
  error changes nothing on screen.
- **Answers.** On `removed`, `absent` or `back` the glue sets the reader
  again, and the notice goes when the labeler is no longer gone. A live
  region that is always there says "Labeler removed." (`removed`,
  `absent`) or "The labeler is back. Nothing was removed." (`back`). It
  is cleared when a removal starts, so a second removal is announced too.
  Focus moves to the next Remove button, or to `main`. `main` gets
  `tabindex="-1"` for that only when it has none, and loses it on blur. On an error the
  notice stays and says "Could not remove the labeler. Try again." (plain
  text in the notice's status, no nested alert).
- **Switch away and back.** A removal's answer that lands while its
  account is not the active reader is dropped. The glue then reloads that
  account's moderation once: at once if its new reader is already
  restored, else when its restore finishes. So the notice does not name a
  labeler that the write already took out. That reload never joins one
  already running for the new reader: the running one may have read the
  prefs before the write. It is queued after it, so the last load reads
  the prefs after the write (#253). A muted-words edit answered while its
  account is away does the same.
- The cover stays the whole time, until the new reader settles it. The
  server and the first client render show only the empty live region
  (the reader signal is empty then).

### Bluesky feeds (#194)

Client render only: every part needs the reader's token. Read only:
Caribou never changes the reader's saved or pinned feeds. The list of feeds
and the rules for reading it are in the `packages/bluesky-client` README,
"Feeds".

**Home tabs.** With a Bluesky account active, Home shows a row of tabs
(`<caribou-feed-tabs>`, built on `<caribou-tabs>`) above the timeline.
Following is first, always, at `/home`. Then each pinned feed, in the
reader's order, at `/home?feed=<feed URI>`. If the address names a feed that
is not pinned, it gets one more tab at the end. While the reader's feeds
load, or if they fail to load, the row is Following alone. The list is
kept per account; a copy under 5 minutes old is used with no request, so a
tab click does not read the prefs again (`packages/state` README); a row of only
Following is not shown. With a Mastodon account active, or none, Home is as
before and ignores `?feed=`.

**A feed's tab.** `<caribou-timeline kind="feed" feed="<uri>">`. Its posts
go through the same card and moderation as Following, and it has Home's
filter context: a card hides when its author is muted or blocked, at once,
as on Following. It does not poll
every 30 s (only Following does), and it is kept like the other timelines
(`feed:<uri>`), so going back to it shows its posts at once. The tab does
not wait for the saved list: it asks for the feed's posts at once. When the
saved list says the feed is gone, the tab shows "This feed is gone. Its
owner may have deleted it." in place of the timeline; once the list is
known, no request goes out for a gone feed's posts. A feed that fails shows
its error with Retry (`getFeed`'s `UnknownFeed` says the feed is gone),
never an empty page. An address whose `?feed=` is not a feed URI says so
(`role="status"`), with a link to Following.

**Scroll.** Each tab is its own address. So, as on Home today, Back and
Forward bring the reader back to where they were on that tab, and a tab
click starts at the top.

**Feeds page.** `/feeds` lists the reader's saved feeds in their order:
Following, then each feed with its avatar, name, creator and description.
Pinned feeds say "Pinned". Each links to its Home tab. A gone feed says
"Not available" and has no link. A failed load shows its error with Retry.
Retry reads again (`force`); its button stays, busy, until the answer. A
failure keeps focus on it; success moves focus to the list. Signed out, the page asks the reader to
sign in. With a Mastodon account active it says that feeds are a Bluesky
feature.

**Nav.** Feeds is a nav item (`onlyOn: 'bluesky'`), in More on a phone. It
shows only after mount and only while a Bluesky account is active: the
server and the first client render do not know the account, so both leave
it out.

### Bluesky compose (#189)

`<caribou-compose-dialog>` with a Bluesky account active. Every rule here
applies only when the dialog's client is Bluesky; Mastodon compose is as
before. The draft and the retry rules are in `packages/state` README
("Bluesky drafts"), the client's calls in `packages/bluesky-client` README
("Compose").

**Controls.** No visibility, no poll, no content-warning text (by
`capabilities`). "Add images" takes images only (`accept="image/*"`), at
most 4. The counter shows graphemes left out of 300. Post is off when the
text is over 300 graphemes **or** over 3000 bytes, counted with the SDK's
`RichText` (`countPost`), as the PDS counts. The SDK loads through
`loadBluesky()` when the dialog opens; until it has, Post is off. A post
may have no text when it has an image or a quote. When the bytes are over
(few graphemes can be many bytes), visible text says "Over the 3000-byte
limit", the counter's name adds it ("270 characters left, over the
3000-byte limit"), and the live region says it once. Post is also off with
more than 4 images, whatever a stored draft holds.

**Images** (`components/_image-fit.ts`). Each picked file goes through
`fitImage(file, 2 MB)`. **Every image is drawn on a canvas and encoded
again as JPEG**, whatever its size: a blob on a PDS is public
(`com.atproto.sync.getBlob`) and the PDS keeps it as sent, so this is what
removes EXIF data, GPS position included, and it turns HEIC, TIFF or other
types into one Bluesky shows. An animated GIF keeps its first frame.

- not an image: refused, "… is not an image."
- cannot be read by the browser: refused, "… could not be read as an
  image." (it cannot be cleaned either).
- long side 2000 px at most (a larger one is scaled down), quality 0.9,
  0.8, 0.7, then the long side × 0.8 each round, until it is at most 2 MB.
  Below a 400 px long side it is refused: "… is too large, even made
  smaller. Pick an image under 2 MB." A transparent image gets a white
  ground (JPEG has no transparency).

At most 4 images, counted across picks: the picker's room is 4 minus the
draft's images minus the uploads in flight. Each image has a local `id`
for its controls (remove, alt text), not its CID: the same file picked
twice is two images with one CID. The upload is the fitted image, never
the original. The alt text field is the draft's: it goes in the post's
embed, with no server call. The page keeps each fitted file in memory by
the image's id. When the PDS answers `BlueskyBlobNotFound` (it dropped an
upload no post used yet), the send unfreezes the record (state rule 1),
and the dialog uploads that file again (the same bytes, so the same CID)
and asks the reader to post again; an image with no file (after a reload)
shows "Not on the server any more. Remove it and add it again." and Post
stays off until it is removed.

**Labels instead of a content warning** (spec 7.4). With at least one
image, a `<caribou-menu>` "Label this media" (anchored, the shared menu's
focus rules) lists Adult, Suggestive, Nudity and Graphic. Each is a toggle button with
`aria-pressed`; the menu's name lists the labels on. Labels go in the
record only with images. Known: the shared menu closes after each choice, so
two labels take two openings (review note N7, left as it is for day one).

**Who can reply, and quotes** (#199; rules in the `packages/state`
README, "Reply and quote limits"). A new post or a quote (never a reply)
shows a button above the toolbar whose text is the limit in plain words,
for example "Everyone can reply. Quotes are on.". It opens a panel
(`<caribou-bluesky-gates>`): a "Who can reply" group with "Everyone" and
"Nobody", then checkboxes for people you mention, people you follow, your
followers, and one of your own lists (a select, its options bound by the
`selected` property so it always shows the draft's list). Then, outside
that group, "Allow quotes". The lists load when the panel first opens. One
`role="status"` line, there from the start, says "Loading your lists…",
"You have no lists." or "Could not load your lists." (then there is no list
choice). The choice is the draft's, so it survives a reload, even with no
text (state G7). The panel is read-only while a send runs. The dialog
passes the panel its account: another account closes the panel and loads
that account's lists (state G8).

**Reply and quote.** `caribou:compose` with `inReplyTo` (a Bluesky post) or
`quote`. The draft takes the strong refs from the post (`reply.root` from
its `replyRef.root`, else the post). No mentions are typed into a Bluesky
reply: a mention is addressed by DID, never by handle text (#177's note).
The dialog opens only when the post's network is the active account's: a
Mastodon account never opens for a Bluesky post, and only a Bluesky account
quotes. On open the dialog reads the post again (`fetchStatus`):

| the post | the dialog |
|---|---|
| `replyDisabled` (reply) or `embeddingDisabled` (quote) on the dialog's own copy **or** on the status cache's copy, checked on open, after the fresh read, and at send. Neither copy is known to be newer, so either one blocks. The fresh read also goes into the cache (`cacheStatus`). | "The author limited replies. You cannot reply to this post." / "The author turned off quotes for this post." Post is off, and a send is refused with that toast. #188 owns the card's buttons; this is the second check. |
| gone (`not_found`) | "The post you replied to was deleted." (or quoted). The draft keeps its text; Post is off. |

**Sending.** `postBlueskyDraft`, under the five rules in the `packages/state`
README ("One post per click", R1 to R5). The open draft takes every draft
the send makes (`onDraft`), the frozen one before the network. Storage
refusing the freeze is a toast, "Could not save the draft, so the post was
not sent.", nothing is sent, and the open draft is unfrozen, so every later
Post is refused the same way until storage works. Every await in the dialog
(fit, upload, re-upload, the target read, the send) captures its owner
(client, account, slot, dialog session) and checks it after; a late answer
for a closed, reopened or switched dialog writes nothing. A failed create is
checked at once (R1): found, the dialog closes as posted; absent, the draft
is open again with the reader's text; the check failed, the toast says
"Post again to retry; it is never sent twice." and the dialog shows "The
last send did not finish. Post checks first, so the post is never sent
twice." (only while no send runs: during a send it would not be true). The
draft gets its rkey when the dialog opens it (state R6), so a dialog closed
and opened again during a send posts the same record, not a second one;
Post waits for the rkey. When a send from an earlier opening of the dialog
ends posted, and the open draft has the same rkey and the same content, the
dialog closes: that text is posted. When another version is the one posted (a late first write after an
edit), the dialog stays open with the edits and says "Your earlier version
was posted." with a link to it (`/@<did>/<rkey>`) that opens in a new tab,
so the open dialog does not cover a page change. After a blob refusal the
toast says only what happened: an image uploaded again, an image to add
again, or "The server refused an image this post named." The reply/quote
block is read live at every render and at every Post.

Tests: `caribou-compose-dialog-bluesky.test.ts` (limits with emoji,
combining marks, CJK and a link; one post after a lost answer, a reload and
an edit; reply and quote refs; the flags; images, alt text, labels, resize,
the 4-image cap and blob recovery); `_image-fit.test.ts`;
`tests/e2e/bluesky-compose.spec.ts` (the real SDK against a fixture PDS: the
counter, a TID rkey, facets, and a lost answer across a reload is one post).

### Bluesky link cards (#200)

The dialog's part. The fetch rules (C1 to C5, and why `cardyb`) are in
`packages/bluesky-client` README ("Link cards"); the draft and the record
(K1 to K6) in `packages/state` README ("Bluesky link cards"). The watcher
is its own module, `components/_bluesky-link-card.ts`.

1. **The card follows the first link.** The text's first http or https link
   (`cardLink`) is the card's link. No link: no card. A new first link
   replaces the card.
2. **No other embed.** No fetch, and no card, while the draft has an image
   or a quote. Adding an image removes the card. Removing the last image
   lets the card come back.
3. **One fetch per pause, not per key.** The fetch starts 600 ms after the
   last change to the link. A newer link aborts the older fetch.
4. **A late answer is dropped.** An answer is used only when its link is
   still the text's first link, the dialog is the same opening for the same
   account, and the draft still has no other embed.
5. **Remove.** The card's "Remove link card" button removes it and keeps that
   link in `cardDismissed`: the same link does not fetch again. Another link
   does. The button goes with the card, so focus moves to the post text.
6. **The preview** shows the title, the description, the link's host and
   the image (the `cardyb` URL, `referrerpolicy="no-referrer"`). It is the
   reader's own draft, not someone's post, so no moderation runs on it.
   A polite live region says "Link card attached: <title>" when a card
   comes, and is empty when it goes.
7. **Post.** `prepareCardThumb` (K4) runs before `postBlueskyDraft`. Post
   says "Posting…" while it runs. A `BlueskyBlobNotFound` for the thumb
   drops the stored thumb, so the next Post uploads it again, and says so.
8. **Mastodon:** nothing changes. Every step above runs only when the
   dialog's client is Bluesky.
9. **A link with no card is asked once.** When `cardyb` gives no card for
   a link, the watcher keeps that link and does not ask again at the next
   pause, for this opening of the dialog. Another link is asked.
10. **No card change under a pending send.** While the draft has `sent` (a
    send whose outcome is not known yet), the watcher does not fetch, add
    or remove a card, and an answer that lands after the send started is
    dropped. The frozen record decides (state R2); a card change would make
    the retry read our own post as another.

Tests: `_bluesky-link-card.test.ts` (rules 1 to 5, 9, 10) and
`caribou-compose-dialog-bluesky-link-card.test.ts` (debounce, a late
answer, remove with focus and the live region, images and quotes, the post
with and without the image, a save from another tab during the upload, a
pending send reopened and retried, Mastodon untouched).

### Bluesky delete and redraft (#190)

The card's Delete and "Delete & redraft" on the reader's own Bluesky post.
Rules, and the order of the steps, in `packages/state` README, "Bluesky
delete and redraft". The rule: nothing can be lost after the delete.

- **Delete** asks first, as for Mastodon. The post leaves every list at
  once. A refusal brings it back: "Could not delete this post. Try
  again." A delete whose outcome cannot be known brings it back too:
  "Could not tell whether the post was deleted. Reload to check." Focus
  goes as for Mastodon.
- **Delete & redraft.** One flow at a time per card: a second click while
  one runs does nothing. A visible `role="status"` line under the post
  says "Reading the post…", then "Getting the draft ready…", then
  "Deleting the post…".
  1. A redraft of this post is stored already (a delete in doubt kept
     it): it opens instead, and nothing is read, uploaded or deleted.
     "You already have a redraft of this post, so it opens. The post was
     not deleted. If it is still up, use Delete." (state README, rule
     D4).
  2. The card reads the record, its images, its reply and quote limits
     (#262) and its reply and quote targets. A failure: "Could not read
     this post, so it was not deleted." A failed limits read says that
     instead: "Could not read the post's reply and quote limits, so it
     was not deleted." The record is not there: "This post is already deleted."
     (info), and the card leaves every list; focus goes to the next post
     when it was in this card.
  3. When nothing in the post can be kept (no text, no image, no quote),
     there is no confirm and no delete: "Nothing in this post can be kept
     in a draft. Use Delete." (info). Else the confirm, "Delete and
     redraft this post?", says what is lost, and adds a sentence for each
     that applies: "The video is not kept.", "The link card is not
     kept.", "Its labels are not kept." (a menu label on a post with no
     images), "Its reply and quote limits are not kept." (a reply with
     limits: a reply cannot have them, G1; or a reply rule the composer
     cannot send, such as another account's list: state README, "Limits
     a redraft keeps"), "The post it replies to is gone, so the redraft cannot be
     posted as a reply." / "The author of the post it replies to limited
     replies.", and the same for the quoted post.
  4. The draft is built, the images re-encoded and uploaded, and the draft
     and image bytes stored. A failure: "Could not get the redraft ready,
     so the post was not deleted: <reason>".
  5. Delete. Focus goes to the next post only when it is still in this
     card (the steps before can take seconds). Failed: as Delete, and the
     staged draft is removed. Unknown: the draft is kept, and the toast
     says so (state README).
  6. The dialog opens on the stored slot (`caribou:compose` with
     `blueskyRedraft: { userKey, slot }`; the dialog sets `opened` on the
     detail). When it cannot open (another composer is open), a toast
     says "Your redraft is saved. It opens the next time you write a new
     post."
- **Plain Delete** removes no draft (state README, rule E). It removes
  the post's reply and quote limits with it, in one write
  (`packages/bluesky-client` README, "Delete", #262).
- **A redraft keeps the limits** of a top-level post: the draft opens
  with them set, as the post had them, except a rule it cannot send (the
  confirm says so first) (#262).
- **The dialog** opens a stored Bluesky slot like a Bluesky new post: its
  refs, images, labels and rkey. It loads the slot's image bytes from
  IndexedDB for the previews and for blob recovery (after a close, a
  reopen or a reload too). The note "Your other unsent draft stays as it
  is…" shows only when the draft's own slot (`new`, `reply:`, `quote:`)
  holds another unsent draft.
- **Targets.** A draft with a reply or quote ref shows the post it names,
  from the cache or read (`fetchStatus`). **While a target is being read,
  Post is off**, and a send is refused ("Checking the post this replies
  to or quotes. Post again in a moment.", an info toast). Gone or
  limited, the dialog's note names the kind ("The post you replied to was deleted." or "The post you
  quoted was deleted."), and Post stays off, as for any reply or quote.
- **A post that may still be up.** A redraft whose delete was in doubt is
  checked when it opens. If the post is still up, a note says "The post
  this redraft came from is still up. Delete it first, or this text is
  posted twice."
- **A tab closed during the delete.** A new post checks for its staged
  draft (state README). Found, with its post gone: a toast says "A
  redraft from an earlier visit was found. It opens the next time you
  write a new post."
- **Labels.** The label menu has four items: Adult (`porn`), Suggestive
  (`sexual`), Nudity, Graphic, as the official app.
- Mastodon's delete and redraft do not change.

### Bluesky card actions (#188)

The card's buttons for a Bluesky post. The writes and their rollback are
in `packages/state` ("Bluesky acks") and `packages/bluesky-client`
("Actions").

| button | Bluesky reader, Bluesky post | other readers |
|---|---|---|
| Reply | on; opens the composer with `{ inReplyTo }`. **Off** with "The author limited replies" when `bluesky.replyDisabled` is set. | off; "Sign in with a Bluesky account to reply" (Mastodon reader) or "Sign in to reply" |
| Quote (Bluesky posts only) | on; opens the composer with `{ quote: status }`. **Off** with "The author turned off quotes" when `bluesky.embeddingDisabled` is set. | off, with the same sign-in hint |
| Boost, Favourite, Bookmark | a repost, a like or a bookmark; one click is one write; a failure rolls back with a toast | off, with the sign-in hint |
| More → Mute, Block | mute or block the author | not shown |

- **The flags come from the newest copy** of the post (the status cache's
  `bluesky`), so a reader's copy that turns replies off turns Reply off.
  The server render and the first client render use the card's own copy.
- **A limited post never opens a composer.** The button is
  soft-disabled (the click and the `r` key do nothing) and the handler
  checks the flag again. The composer checks a third time at submit.
- **Six controls on a small phone.** Up to 480 px wide, a bar with Quote
  starts under the avatar, its gaps shrink and its buttons have less
  side padding (each stays 44 px). A Bluesky count of 1000 or more is
  short: 2140 is "2.1K", 12345 is "12.3K" (`shortCount`; the
  description keeps the whole number). With such counts the bar fits on
  one row from 360 px. At 320 px it can wrap to a second row; the page
  never scrolls sideways (`bluesky-actions.spec.ts` measures 320, 360
  and 375 with 312 / 2140 / 12345). These rules match only a Bluesky
  card, so Mastodon cards keep their layout and whole counts.
- **Follow from unknown state.** A Bluesky ack, or a read made while
  blocked, can leave `following` unknown (state README, A1 and R2-1).
  The profile header and search show no Follow button until a read
  fills it (`relationshipKnown`). The header still shows Unblock when
  the block is known.
- **List blocks and mutes.** Unblock and Unmute refuse a block or mute
  that comes from a list, with a toast that says so (state README, A3).
- **A Mastodon card has no Quote button** and its other buttons are as
  they were.
- **Block confirm.** For a Bluesky account (card, profile header, Settings
  → Moderation), the question ends "Blocks on Bluesky are public. Anyone
  can see that you blocked this account." A Mastodon block's text is
  unchanged.

### Act as another account (#197)

With more than one Bluesky account signed in, the reader can favourite,
boost or bookmark a Bluesky post as another of them, with no switch. The
state rules are in `packages/state` ("Act as another account"). The
Mastodon part (#131) is still open: a Mastodon post shows no picker.

1. **The menu item shows only with an account to pick.** More → "Act as
   another account…" shows on a Bluesky post when another Bluesky account
   is signed in. It shows for any active account, Mastodon too. Every More
   menu on a card has one name: "More actions for post by @handle" (the
   reader's own post: "More actions for your post"). The menu shows after
   the first render; the server render has none ("Post links").
2. **The picker lists only accounts on the post's network.** Each row
   names the account by handle. An expired account says "Signed out. Sign
   in again to use it." and has no buttons.
3. **The dialog says which account acts.** Picking an account reads the
   post as that account. Its own Favourite, Boost and Bookmark show, each
   with `aria-pressed` from that read and a name that ends "as
   @handle". Nothing shows before the read lands. A write that account
   made a moment ago still shows after a reopen or a new pick, while the
   AppView lags (state rule 8), so its undo deletes that record.
4. **The card does not change.** The other account's write never sets
   the card's flags or counts (the active reader's view). The dialog
   shows the other account's flags.
5. **Every answer is shown as it is.** A write in flight soft-disables
   its button. A status line (`role="status"`) says what changed and as
   whom: "Favourited as @bob.example.com."
   A failure says so (`role="alert"`) and the button keeps its old state.
   A session that is gone says the account is signed out, and nothing is
   written. Once signed out, no answer that lands later (a read, or
   another action's ack) brings the buttons or a "Done" line back.
6. **The dialog closes when the active account changes.** An answer that
   lands after it closed changes nothing.
7. **Focus.** It is a modal `<dialog>`. Focus starts on the first account.
   Escape closes it, and focus goes back to the card's More button.

### Bluesky SSR (#185, #186)

Phase 3. The server paints a Bluesky profile and thread with no token
(spec 8). `server/lib/bluesky-public.ts` is the one place that fetches
them.

**The kill switch.** The server paints Bluesky routes unless the env var
`BLUESKY_SSR` is `0`, `false`, `off` or `no`, in any case
(`server/lib/bluesky-flag.ts`, read before the SDK loads). Unset, or any
other value, means on. At start the server logs one line,
`[caribou] Bluesky SSR is on (unset)` or `… is off (BLUESKY_SSR="0")`
(`server/plugins/bluesky-ssr-log.ts`). With it off, a Bluesky route
renders as it did in phase 2b: the client renders it for a Bluesky account.
Deploy notes: `docs/deploy.md`, "App env vars for Bluesky".

**What the server fetches.** Only `BLUESKY_PUBLIC_APPVIEW` (default
`https://public.api.bsky.app`), through `upstream-cache.ts`, with a fixed
TTL per call (`BLUESKY_TTL`): `TTL.BLUESKY_PROFILE`, `TTL.BLUESKY_AUTHOR_FEED`
and `TTL.BLUESKY_THREAD` are 30 s, the AppView's `max-age`; label
definitions are `TTL.BLUESKY_LABEL_DEFS`, 1 h. An error or a 429 is never
cached.
Never a handle's own domain, never a PDS, and no redirect is followed
(`redirect: 'error'`). Calls: `app.bsky.actor.getProfile`,
`app.bsky.feed.getAuthorFeed` (`includePins` for the first page of Posts, the tab's filter, the
`max_id` query as the cursor), `app.bsky.feed.getPostThread`, and
`app.bsky.labeler.getServices` for Bluesky's labeler.

**Route rules (spec 8.4), in this order.** `routeOf(segment)` in
`components/_bluesky-route.ts`:

1. `@name@host` (a second `@`): Mastodon, remote account.
2. `@did:…`: Bluesky, by DID.
3. `@name` with a dot: Bluesky, by handle.
4. `@name` with no dot: Mastodon, local to the cookie's server.
5. `/@<handle or did>/<id>`: a Bluesky post when rule 2 or 3 matched.

The server reads the route segment percent-decoded once (`decodeSegment`),
as the client reads the address (`routeSegment`), so `/@did%3Aplc%3Aalice`
and `/@alice%40example.social` mean the same route on both sides.
Before any fetch the server checks the syntax: the DID, the handle and the
record key, with `@atproto/syntax` (`@beatzball/caribou-bluesky-client/syntax`).
A bad one gets a 404 page in the shell and no request.

**Links Caribou builds.** `profilePath` never makes a bare dotted `/@name`
for a Mastodon account: rule 3 would read it as a Bluesky handle. With no
host it takes the host from the account's `url`. With no host and no URL, a
dotted name links to a search for the account. `postPath` gives
every local acct a host ("Post addresses"): the host given, then the
account URL's host. With neither, a dotted name's time links to the post's own `url` on
its server (a new tab) when that is an http(s) URL, and is not a link at
all when it is not. The status card and the quote card both use it.

**A page opened by DID** (`/@did:plc:…`) replaces the address bar with the
handle form in `firstUpdated`, never in `render`, with `history.replaceState`.
Not when the handle is `handle.invalid`, and not on a hidden account.

**Moderation.** The server runs `moderate()` with `LOGGED_OUT_PREFS` and
Bluesky's label definitions, as a signed-out reader's client would. When the
definitions cannot load, `moderate()` gets `null` and covers every label it
cannot define (fail closed). The covers, the veil and `noOverride` come from
the same plain data on the server and in the first client render.

**`!no-unauthenticated` (spec 8.3).** Content from an author appears in
signed-out SSR only if that author's own labels were read and none is
`!no-unauthenticated`.

- Per author, everywhere an author's content can appear: the profile, each
  feed item, the reposter of a repost, a quoted post, the parent and root of a
  reply, every post in a thread, and a record card's creator.
- An allow-list, not a block-list: an author shows only when the code has
  **seen** it whole (`isProvenVisible`): an object with a `did:` DID, a
  string handle, and a `labels` array of objects with no
  `!no-unauthenticated`. A missing author, a partial one (no DID, no handle,
  no labels), or `labels` that is null or not an array is hidden.
- The server checks each author slot by name before mapping: the profile,
  each feed item's author and reposter, and every thread post's author. A
  failed one becomes a marker with only its DID, `handle.invalid` and the
  label. A feed item's `reply` is dropped. `mapEmbed` checks a quoted
  author and a record card's creator the same way for a signed-out copy;
  a known record card with a missing or partial creator is the notice card.
- A hidden account in the page data has `handleInvalid: true`, so any path
  built from it is a DID path, never `/@`.
- The server filters before the data goes into `serverData`. A hidden
  author's display name, handle, avatar, banner, bio and post text are not
  in the response at all: not in the body, the title, a meta tag or the
  page data.
  - A hidden profile: the page sends the shell and "This account asked to
    be seen only by signed-in readers." Its posts are not fetched. The page
    data has no handle.
  - A hidden post (its author or its reposter is hidden): the item keeps its
    id, time and reply link, and nothing else. The card renders the notice.
  - A hidden quoted post: the quote card's notice (`mapEmbed`).
  - A hidden record card creator: the card is the notice, with no name,
    description or image (`mapEmbed`).
  - A feed item's reply parent and root are not in the page data.
  - A thread opened by a hidden author's handle: the page data does not
    keep the handle; the client reads it from the address after the first
    render.
- In the client: with no Bluesky account active (signed out, or a Mastodon
  account), the notice stays, and the first render equals the server's. With
  a Bluesky account active, the page swaps in its own client render after
  hydration, which fetches as the reader and shows the account.

### Bluesky SSR: rate limits (#187)

All signed-out SSR comes from one server address, and the AppView's limit
is not documented (spec 12.1). So a 429 never becomes an error page.

1. **A 429 defers the page.** When the AppView answers 429, the page data is
   `{ kind: 'deferred', appview }`, with no handle and no post id (the server
   did not learn whether the account is hidden). The server render is the
   loading shell ("Loading…"), and so is the first client render.
2. **Back off.** After a 429 the server makes no Bluesky SSR fetch until
   `Retry-After` has passed: whole seconds or an HTTP date, at least 1 s,
   at most `BACKOFF_MAX_S` (60 s); `BACKOFF_DEFAULT_S` (30 s) when the header
   is missing or unreadable. Every Bluesky page in that time is `deferred`,
   with no fetch. A 5xx or a network error is an error page as before, with
   no back-off. **A rate limit is never turned into "no data"**: a 429 on
   any call, label definitions included, reaches the page fetcher, which
   defers. Only other label-definition failures give "not loaded" (moderation
   then covers, fail closed).
3. **The browser reads it.** After hydration, a deferred page reads its
   route from the address and asks `appview` (the origin the server named)
   itself. With a Bluesky account active, it swaps in the signed-in client
   render as any Bluesky page does. Otherwise (signed out, or a Mastodon
   account) it runs `signedOutProfilePage` / `signedOutThread` from the
   package (`components/_bluesky-public.ts`): the **same** guard, mapping
   and moderation as the server, before anything renders, with the
   browser's DOMPurify for the HTML. The SDK comes in the `bsky` chunk,
   loaded only on a deferred Bluesky page. A failed browser read is the
   page's error message, which names the address the reader typed.
4. **A late answer is dropped.** The browser uses its result only if its
   page is still connected and the address is still the one it started
   from (`stillOn` in `components/_bluesky-route.ts`). It checks before it
   sets the page's data and before `replaceDidRoute`, so a slow answer never
   changes the page or the address the reader moved on to.
5. **Not kept.** The page cache never keeps a `deferred` page
   (`_page-cache.ts`): it is only a loading shell, so a revisit asks again.

**The reader check skips Bluesky posts.** `loadReaderViewFrom` asks a
Mastodon reader's server for its copy of server-rendered posts. It never
sends a Bluesky post there: the id means nothing to that server, and the
post would end up "Could not check".

### Bluesky search and hashtag page (#192, #193)

Spec 8.2 and 9. Both render on the client only: post search needs a token
(the public AppView answers 403), and the server does not know the reader.

**Search** (`<caribou-search>`) with a Bluesky account active. The page,
the address rules and the "newest search wins" rule are the ones in
"Search" above. The server render does not change.

- **Who asks.** The active Bluesky client, with the reader's token:
  `searchActors` for People and `searchPosts` for Posts, 20 of each,
  asked together. If either one fails, the search shows its error.
- **Hashtags.** Bluesky has no hashtag search. The tab shows the query as
  one hashtag, linked to `/tags/<tag>?net=bsky`, when the query (less one
  leading `#`) is a hashtag name (`parseTagParam`). Otherwise it says
  "Bluesky does not search hashtags. Type a hashtag name to open its page."
- **A web address** is searched as text. Bluesky has no `resolve`, so no
  address note shows.
- **More results.** When an answer has a cursor, a "More people" or "More
  posts" button sits under that list. It reads the next page of that kind
  only and adds the new items at the end (an item already shown is not
  added again). No cursor, or an empty page: no button. A failed page keeps
  the list and says "Could not load more." with Retry. Each kind pages from
  its own cursor. The button stays focused while it is busy; when the last
  page removes it, focus moves to the first new result; else to the list
  (the page added none); else to the "No … found" notice (every row was
  filtered, so the list went too). Never to the body. A new query, a new
  account or a late answer for an older search drops the page.
- **Empty.** "No people found for “q”." and "No posts found for “q”.", as
  on Mastodon.
- **Errors.** A 429 says "Bluesky is getting too many requests. Wait a
  minute, then try again." Any other failure says "Search failed." Both
  have Retry.
- **People and moderation.** Each row reads the account's own
  `bluesky.moderation` (the client runs `moderateProfile` on every actor).
  Until the decision is settled for the reader (`blueskyDecisionSettled`),
  the row shows "Checking this account against your moderation settings…"
  with a blurred face, no name, no link and no Follow. Then:
  `profileList.filter` leaves the row out; `profileList.blur` shows
  "Someone (Content warning: …)" with no name, link or Follow;
  `avatar.blur` blurs the face. No decision is covered (fail closed). A
  row links to `/@<handle>`, or `/@<did>` when the handle is not valid,
  with the handle (no host) under the name. Follow works as on Mastodon,
  through the relationship cache.
- **Posts** render with `<caribou-status-card>`, the same as the
  timeline: the card applies the labels, mutes, blocks and the veil.

**Hashtag page** `/tags/<tag>?net=bsky`.

- **Server.** `net=bsky` sends `{ kind: 'bluesky', tag }` and fetches
  nothing. A name that is not a hashtag is still "not a hashtag".
- **Server render and first client render:** the tag heading and "Sign in
  with Bluesky to see posts with this tag.", with a "Sign in" link to
  `/?add` (with an account active, `/` forwards to Home) and a link "See
  #tag on Bluesky" to `https://bsky.app/hashtag/<tag>`. So the page works
  with JavaScript off.
- **After mount, with a Bluesky account active,** the notice gives way to
  `<caribou-timeline kind="hashtag">` with the Bluesky client. The client
  reads `searchPosts` with `q=#<tag>` and `sort=latest`, the same query
  bsky.app's hashtag page sends, 25 a page, cursor paging. A poll is a
  catch-up by the seam 7 rule. The timeline has `net="bsky"`: it keeps its
  own store (`hashtag:bsky:<tag>`, apart from the Mastodon page's
  `hashtag:<tag>`), and its "Older posts" link keeps `net=bsky`. A 429 says the same as in search; another
  failure shows the client's message (`packages/bluesky-client` README,
  "Search"). Both have Retry.
- **With a Mastodon account or none active,** the notice stays. A switch of
  account swaps between the two.
- **No Follow.** The tag header shows Follow only when the active client
  has `capabilities.followTags` (Bluesky does not).
- `/tags/<tag>` without `net=bsky` is the Mastodon page. Its timeline shows
  only with a Mastodon account active. After mount, with a Bluesky account
  active, the page replaces the address with `/tags/<tag>?net=bsky`
  (`blueskyTagRedirect`; an older Mastodon page's `max_id` is dropped) and
  shows the Bluesky body. Once rewritten, the page stays the Bluesky page
  whatever account is active, so the address and the body agree. A page
  whose data is for the Mastodon page but whose address already has
  `net=bsky` counts as rewritten: on a full load the router's copy of the
  page gets the server's data after the first copy rewrote the address
  (#254). New page data on the same element checks again.

**Tag links in Bluesky posts.** The facet renderer links a tag to
`/tags/<tag>?net=bsky` (`packages/bluesky-client` README, facets). A plain
click on one, in a Bluesky card or quote, opens it in the app when the tag
is one of the post's `tags`; any other link is left to the browser.

### Bluesky muted words (#196)

`/settings/moderation` lists and edits the reader's Bluesky muted words
(`packages/bluesky-client` README, "Muted words"). Only with a Bluesky
account active. With a Mastodon account the page is as before.

1. **Where.** With a Bluesky account active, the page's first section is
   "Muted words" (`<caribou-muted-words>`), in place of the server filters
   section. The mutes and blocks sections stay. The page renders in the
   browser only, so the server and the first client render do not differ.
2. **The list** is the active reader's `prefs.mutedWords`
   (`blueskyReader`). Each row: the word, where it applies ("Text and
   tags" or "Tags only"), who ("Everyone" or "People I do not follow"),
   and when it ends ("Until <date>", or "Expired" for a past
   `expiresAt`). An expired word stays in the list, with Remove. Until the
   reader loads: "Loading muted words…". Prefs not loaded: an error line
   and Retry (the moderation reload). Each row has its own key: a word with
   no id is keyed by its value and which copy of that value it is, so two
   such words are two rows.
3. **Add**: the word, where (default text and tags), how long (forever,
   24 hours, 7 days, 30 days) and who (default everyone). An empty word
   says so and sends nothing. A word typed while a save runs is kept: the
   field empties only if it still holds the word that was sent. Each row
   has Remove (no confirm, as in the Bluesky app). When the row leaves the
   list, focus goes to the next row's Remove, else the previous one, else
   the word field; not when the reader has moved focus elsewhere.
4. **One write per click.** A button is busy while its write runs, and a
   click on a busy button does nothing. Writes from two buttons run one
   after the other (the client's queue), so neither is lost.
5. **One account.** A write belongs to the account active when it
   started. Its answer, or its failure, is shown only while that account
   is still active and the element is still on the page. An account change
   or leaving the page clears the busy and error state.
6. **Nothing shown that did not happen.** The list changes only from the
   prefs the client loads after the write. A failed write leaves the list
   as it was and says so (a line and a toast). A write that worked when
   the load after it failed says "Saved, but your settings did not load
   again", with Retry.
7. **Applies at once.** After an edit the prefs the client loaded go to
   the reader signal. When the words changed (this write, or another app's
   that the fresh read found), every keep-alive cache is emptied
   (`clearKeptAlive()`), so the next page the reader opens fetches again
   and is judged with the new words. No page reload. That empties all of
   them, all the active account's: the kept page data (`_page-cache.ts`),
   the timeline and thread stores, and the cards' memory of covers the
   reader opened with Show and filtered posts they showed. Those covers
   close again, which is right: the words that decide them changed. While
   an edit runs, the active client's calls wait for it, so a page opened
   meanwhile is judged with the new words.

## Accounts

A reader can be signed in to several accounts, on several servers, with one
active. Accounts live in the browser; the server keeps no session.

**Storage keys** (localStorage, through `@beatzball/caribou-state`):

| key | holds |
|---|---|
| `caribou.users` | every account: `[userKey, session]` pairs, in sign-in order |
| `caribou.activeUserKey` | the active account's `userKey` (`name@server`), or `null` |
| `caribou.prefs.<userKey>` | that account's settings: `theme`, `defaultTimeline`, `shortcuts`, `lastSeenNotificationId` (removed on its sign-out; a 401 keeps it) |
| `caribou.drafts.<userKey>` | that account's compose drafts (removed on its sign-out; a 401 keeps them) |
| `caribou.signedOut` | marks of the sign-outs the reader asked for, for the other tabs: hashes, with no name and no token |
| `caribou.signInsSeen` | hashes of each account's sign-ins in this browser, until its sign-out marks them all |
| `caribou.textSize` | the text size, for this device and every account: `xs`, `sm`, `md`, `lg` or `xl` as plain text (not through `caribou-state`; see Settings) |
| `caribou.theme` | the last theme chosen on this device, for when nobody is signed in: `dark`, `light` or `system` as plain text; it names no account and a sign-out keeps it (not through `caribou-state`; see Settings) |
| `caribou.accent` | the accent color, for this device and every account: `blue`, `purple`, `pink`, `red`, `orange` or `green` as plain text (not through `caribou-state`; see Settings) |
| `caribou.motion` | `stopped` when the reader stopped the scene of the front page, for this device (not through `caribou-state`) |

**Switching reloads the page.** A switch from the account menu, a sign-out
that leaves another account, and a 401 on the active account all change the
state at once and then call `land()` in `components/_switch-account.ts`. That
one coordinated landing points the instance cookie at the new active
account's server, then does one full navigation: the same page when it means
the same for any account (`pathAfterSwitch`), else `/home`; `/` when no account
is left. When the new active account is Bluesky, `/local` and `/public` go to
`/home` (Bluesky has neither). A Bluesky profile or post path (`/@did:…`,
`/@<dotted handle>`, either with `/<rkey>`; spec 8.4) is kept when the new
account is Bluesky: a DID and an AT URI are global, but only a Bluesky
client can read them. To a Mastodon account it goes to `/home`. A Bluesky account has no server, so
no cookie is written for it.

**Other tabs** (#214). `components/_other-tabs.ts` follows the accounts that
other tabs store. When the reader signs out of an account, every tab that
shows it lands too, so a shared computer keeps no private posts on screen. A
401 in another tab, a switch, a sign-in, or a sign-out of another account
moves nothing here: only the account list changes. A page that comes back
from the page cache follows the same rules (`installRestoreHandler`). A page asks
`activeUserKey` who is signed in, never `localStorage`: another tab can have
another active account. The rules are "Other tabs" in
`packages/state/README.md`.

**The app registration.** Caribou registers itself once at each Mastodon
server (`apps:<server>:<origin>`). Every sign-in through one registration
gets the same token, so a registration stays as long as its server knows it.
A sign-in with one that is a day old or older first asks the server
(`checkMastodonApp`, 5 s). A 401 with the error `invalid_client` means
unknown, and Caribou registers again. A 200 counts only when a made-up
registration, asked about at the same time, is refused: some servers say yes
to everything. No answer changes nothing. A server that cannot tell gets a
new registration after 7 days, and the old one is kept (below), because its
tokens can still live. The same happens at once when the scopes or the
callback address in the code are not those the registration was made with.
The state of a sign-in holds the registration it
started with, so a replacement in between does not break it. One that issued
a token is also kept under `kept-apps:<server>:`, at most 5 for each server;
the oldest go first. A sign-in that nobody finished keeps nothing.

**Sign out on all devices** (#365). Mastodon gives the same token to each
browser that signs in through the same app registration, so a normal sign-out
never revokes it: that would sign out the other browsers. /settings has a
separate button for that, one for each Mastodon account
(`components/caribou-signout-all.ts`, `_signout-all.ts`; server part
`server/lib/signout-all.ts`).

1. **Revoke first.** `POST /api/signout-all` with `{ server, token, clientId }`
   asks the reader's server to revoke the token, with the registration that
   issued it (rule 3). Then it reads `verify_credentials` with the token. Only a 401
   there is `done`: Mastodon also answers 200 for a token it does not know.
   Then the browser signs out as usual and its other tabs follow.
2. **Else the account stays signed in.** `failed` (no answer, a 5xx, a 429)
   offers Retry. `refused` (the server says no, or the registration is not
   stored) links to the server's own list, `/oauth/authorized_applications`.
   Both offer "Sign out only here". The text says "not confirmed": the token
   can be dead already, for example when only the check got no answer.
   A yes counts for the sign-ins the account had at the question. When it has
   another one since, Retry asks again and nothing is sent for the new one.
3. **The right registration.** A sign-in stores the `clientId` of its
   registration, and the server keeps that one ("The app registration"
   above). An older sign-in has no `clientId`; for it the current
   registration and then the kept ones of the same server are tried, newest
   first, within 10 s.
4. **The words never promise all devices.** Two sign-ins through different
   registrations have different tokens, and one revoke ends one of them. The
   text says so, and links to the list where the reader can end them all.
5. **Limits.** Same-origin only, 10 calls a minute for each address, 10 s for
   each request. The token and the client secret go to the account's own
   server only, and into no log, error, URL or answer.
6. A 401 that this tab gets for the account while the revoke runs is ignored
   (`revoking` in `_unauthorized.ts`): the sign-out itself finishes the work.
   In other browsers the 401 ends the sign-in in the normal way.

Bluesky has no such button: each sign-in there is its own session, and an app
cannot end the others. A line links to the account page of the reader's
server (https://atproto.com/guides/account-management).

**Kept data** (#215). A 401 keeps the account's drafts, private notes and settings.
/settings lists such accounts, also with no account left, with a delete
button that asks first (`caribou-settings-kept.ts`).

**The account plate** (#472) is the account menu's button at the top of the
nav rail: the network in words, then the handle and its server on two lines.
The server does not know the account, so it renders both network words and
empty lines. The head script (`server/lib/network-head.ts`) sets
`--caribou-plate` before the first paint, so the plate's room is there, or
not, from the first frame. From 768 to 1023 px only the avatar shows and the
words stay in the button's name. The version and the links are in the rail's
footer, from 1024 px.

**Avatar shape.** Round for Bluesky, square for Mastodon. A component adds
the class `avatarShape(account)` (`components/_network.ts`) to each picture
of a person and has a `.round` rule. It reads the account only, so the
server render has the shape too. A feed's picture is not a person's.

**Account names.** `fullHandle` is `@name@server` for Mastodon and `@handle`
for Bluesky. A Bluesky account row, in the rail's account menu and on
/settings, says "Bluesky" in its accessible name (`networkLabel`): the
network icon is hidden from assistive technology, and `alice@example.social`
and `alice.example.social` look alike. Mastodon rows do not change. Requests that arrive while a landing runs join it. A 401 on an
account that is not active removes only that account, with no reload.
A 401 for an earlier sign-in of an account (`generation`) changes nothing.
`caribou:session-expired` marks the account expired and changes nothing on
screen. The rules are "Session rules" in `packages/state/README.md`.

**The instance cookie** (`caribou.instance`, httpOnly) names the server that SSR
reads `/local`, `/public` and threads from (`server/lib/instance-cookie.ts`).
The browser cannot write it, so the app asks `POST /api/instance` with
`{ server }`. A cross-site request gets `403`; a server this deployment has
no app registered with gets `400`. Sign-out never clears it, so the public
feeds keep their server. At start, `app-main.ts` heals a stale cookie: when
the page's instance came from the cookie and differs from the active
account's server, it posts once (`healInstanceCookie`).

**Signing in** is one field for both networks, with an arrow button in it
(`caribou-signin-form.ts`). The arrow lights up when there is text. It is never
disabled: a press with no text says what to type. On `/` the words stand on the
scene: they reach 4.5:1 against every color of it, and the field and the arrow
never move when the words under them change.

1. `_signin-target.ts` reads the text. `@name@server`, or the address of a
   Mastodon profile, is Mastodon. `@name.example.com`, `….bsky.social`, a DID
   or a bsky.app profile is Bluesky. The page says in words where the reader
   goes next, and sends nothing while they type.
2. Any other name with a dot can be a Mastodon server or a Bluesky handle. On
   Continue the form asks `POST /api/signin/check` once. It is same-origin
   only, counts with the sign-in starts, and asks the name for Mastodon's
   instance data through `upstream-fetch.ts` and the handle resolver for a
   DID. When one says yes and the other a sure no, the sign-in goes on.
   Anything else asks the reader: both, none, or a check that could not tell
   (no answer in time, a 401, 403 or 429, a 5xx). When a start for such a name
   fails, the page asks too.
3. The text, the answer, a sign-in in flight and the focus are shared by the
   two mounts a full page load can have, so they survive the router's swap.
4. New text, Cancel, leaving the page and Back from the page cache end a
   sign-in on its way. Its late answer moves nobody. A second start waits for
   the end of the first, because each sets the one sign-in cookie.
5. Sign-in needs JavaScript: a script keeps the session in the browser.
   Without it, the form says so. The field has no `name`, so Enter does not
   put the text into the address.

**Sign-in is bound to the browser that started it.** `POST /api/signin/start`
is same-origin only (else `403`). It sets a random nonce in a `caribou.signin`
cookie (HttpOnly, SameSite=Lax, path `/api/signin`, 10 minutes, Secure on
https) and keeps only its SHA-256 in the OAuth state entry.
`/api/signin/callback` compares them in constant time before any token
exchange, uses the state up either way, and clears the cookie
(`server/lib/signin-binding.ts`). A callback URL opened in another browser
goes to `/?error=state_mismatch`; a callback with no `caribou.signin` cookie
at all (cookies blocked, or finished in another browser) goes to
`/?error=no_cookie`. One sign-in at a time per browser: starting a second one
replaces the cookie, so the first one's callback fails. A client IP can start
or check 30 sign-ins per minute (then `429`). The state files of sign-ins that nobody
finished are removed at start and every hour
(`server/plugins/state-sweep.ts`).

**Completing a sign-in.** On success the callback does not redirect. It
answers `200` with the completion page itself
(`server/lib/signin-complete-page.ts`): the session (token, server, `userKey`,
VAPID key) sits in a `<script type="application/json">` block, and the page's
one script stores it in `caribou.users`, makes it active, takes the callback
URL out of history and goes to `/feed`. The response sets the instance cookie
and has `cache-control: no-store`, `referrer-policy: no-referrer` and a CSP
that lets only that script and style run. The token is never in a URL, so a
link cannot sign a reader in to someone else's account. `/signin/done`, where
sign-in used to end with the session in the URL fragment, now only shows
"Something went wrong… Return to start" and stores nothing.

**`/` goes to the default timeline when an account is active**: `/home`, or
`/local` or `/public` when chosen on /settings. The server cannot know
(the accounts are in the browser), so it renders the sign-in page for every
reader. On `/` only, an inline script in the head
(`server/lib/root-forward-head.ts`) reads the stored accounts before the
first paint and calls `location.replace()` with that timeline, so `/` leaves
no history entry.

Before it leaves it shows the loading screen (`components/_splash.ts`): the
logo, a creeping ring and "Loading…". Chromium never paints a page whose
parser a navigation stopped in the head, so the script first ends `/` with
`document.write('<plaintext hidden>')`: the rest of `/` becomes hidden text,
nothing in it runs, and the screen paints. The theme head script runs before
it on `/`, so the screen has the reader's colors. The target timeline goes on
with the same screen (`server/lib/timeline-splash-head.ts`, a child of
`<html>` outside the rendered page, so hydration does not see it) until it
shows posts, an error, the empty notice or a placeholder (`settleSplash`). A
client-side forward shows it too. While it is up the body is `inert`, so
keyboard focus stays on the screen; leaving the timeline (Back, a link)
removes it at once. After 3 s it shows links to the timeline and to sign in;
after 10 s it goes, whatever happens. With reduced motion the ring stands
still and there is no fade.

When the script
keeps the reader on `/`, it marks `<html>` with `data-caribou-root`, and the
router does not check that load again (the error banner may have consumed a
stashed error by then). A client-side navigation to `/` is checked in
`pages/index.ts`, with the same rules (`components/_root-forward.ts`). `/` stays for `/?add`,
for a sign-in error (`?error=`, or the stashed `caribou.error`), and with no
active account. With storage blocked, or without JavaScript, `/` stays the
sign-in page. The page policy allows the inline script by its hash
("Security headers").

**Adding an account** is `/?add`: the sign-in form, which keeps the stored
accounts. The new account becomes active; signing in to one already stored
replaces its token in place. Opened with no account (a stale link), it is the
plain landing.

## Settings

`/settings` holds the active account's settings, saved at once in
`caribou.prefs.<userKey>` through `readPrefs` / `updatePrefs` from
`@beatzball/caribou-state` (they keep the other keys). The server renders
the sign-in placeholder; the page renders the sections after it has read
the session, so a section may read storage when it connects.

**Sections** are listed in `components/_settings-sections.ts`, in page
order. Each is its own element (`caribou-settings-<name>.ts`) that renders
only its controls; the list gives it a `<section id>` and its `<h2>`. To add
one, write the element and add one entry to the list. `/settings#<id>`
scrolls to a section (`<caribou-settings>` does it, because the sections are
in its shadow root, out of reach of the browser's own fragment scroll).

**Storage can refuse.** The page reads the session from `activeUserKey`, not
from storage, so it never throws. With storage blocked it shows the defaults
and a note that they cannot be saved. When a save is refused (blocked or
full), the control goes back to the stored value and a `role="status"` line
says it was not saved.

**Theme**: dark, light, or system. Signed in, it is the account's own
setting, and dark when the reader never chose. With nobody signed in, it is
the last theme chosen on this device (`caribou.theme`); with none, or with
storage blocked, the page follows the system. A sign-out removes the
account's settings, so the device key is written with each choice, and
copied from the active account when the app starts and on an account switch
(for choices from before the key). An account that never chose writes
nothing. A browser without `matchMedia` gets dark for "system", and a page
without JavaScript is dark. Before the first paint an
inline script at the end of every page's head (`server/lib/theme-head.ts`;
also the 404 page and both sign-in pages, whose CSP allows it by hash)
sets `data-theme` on `<html>` and the theme-color meta. After that `startTheme` (`components/_theme.ts`, from
`app-main.ts`) follows a change on /settings, an account switch, and the
system's setting. The unit tests run both on one table of cases. `<html>`
is outside every template, so hydration is not touched. Light tokens are `[data-theme="light"]` in
`packages/design-tokens/tokens.css`. `tests/e2e/settings.spec.ts` and
`tests/e2e/theme-visitor.spec.ts` check the first frame. Playwright's own
system setting is light, so a signed-out spec is light unless it says
`test.use({ colorScheme: 'dark' })`. While a full-screen dim is open (the media viewer calls
`dimChrome`), the theme-color is that dim over the page color, so the
browser's bars look dimmed too; `startTheme` keeps it right through a
theme change and gives the page color back on close. The viewer's dim
levels are in `components/_media-dim.ts`, one table for the backdrop, the
edge strips and the theme-color (`tests/e2e/media-viewer-edges.spec.ts`).

**Text size**: Smallest, Smaller, Default, Larger or Largest (`xs` to `xl`;
`md` is the default). The picker is one row of five native radios, smallest
on the left. Each shows "Aa" at the size its step gives the page, in the
browser's own size (`font-size: medium`), so the row looks the same at
every step and fits a 320px phone; the "Aa" is hidden from assistive
technology, and each radio is named by its step. At a 16px browser size the
steps are 13, 15, 17, 21 and 25px (81.25%, 93.75%, 106.25%, 131.25% and
156.25%). Unlike the rest of the page it is per device, not per account:
one key, `caribou.textSize`,
applied for every account and when no one is signed in. It can only be
changed while signed in, though: `/settings` needs an account. Before the
first paint an inline script (`server/lib/text-size-head.ts`, beside the
theme script, and allowed by hash on the sign-in completion page) sets
`data-text-size` on `<html>`; the default sets none and takes the plain
`html` rule in `tokens.css`, so a page without JavaScript has it too. The
one page it does not reach is `/` with an active account: the forward ends that document
first, so the loading screen (a fixed 16px on purpose) and, after the time
limit, the stuck page show at the browser's own size. `tokens.css` maps
each step to a percentage root `font-size` (`TEXT_SIZE_PERCENT` in
`components/_text-size.ts` is the same table; a unit test keeps them and the
sign-in page's copy equal), so it scales the reader's own browser size and
zoom still works. Text is in `rem`, so one value moves it all: write new
font sizes in `rem` or `em`, never `px`, and give boxes that hold text room
to grow (wrap, `min-width: 0`). Text fields are the exception at the small
end: they inherit the page font but never go under 16px
(`font-size: max(1em, 16px)`), because iOS Safari zooms the page into a
focused field with smaller text. At Default and above that changes
nothing. Layout that has to hold at Largest: the desktop rail's column grows
past 200px with the text (`caribou-app-shell.ts`), a post's action bar and
a profile's counts wrap, and the phone bar's icons stop at 26px, so the bar
stays 61px at every step (`scroll-padding-bottom` counts on it).
`startTextSize` (`components/_text-size.ts`, from `app-main.ts`) follows a
change on /settings and in other tabs (the `storage` event).
`tests/e2e/text-size.spec.ts` checks the first frame.
`text-size.mobile.spec.ts` checks, at the largest step on a 320px phone,
the pages listed in `PAGES` (`tests/e2e/_text-size.ts`: home, a thread, a
profile, notifications, search, settings, both sign-in forms and Muted
words), the More menu and the compose dialog, and that every text field is
16px or more at Smallest. Both specs also check that every post's action
controls stay inside the post.

**Accent color**: Blue (the default), Purple, Pink, Red, Orange or Green,
a row of swatches under the text size (`<caribou-accent-picker>`, a
native radio group: each swatch is named by its visible color name, and
the checked one has a check mark and a ring). It changes only the accent:
links, the primary button, a pressed toggle, the selected tab, the focus
ring. Like the text size it is per device, in `caribou.accent`, and an
inline head script (`server/lib/accent-head.ts`, beside the text size
script; also on `/` before the forward, so the loading screen there has
it) sets `data-accent` on `<html>` before the first paint; the default
sets none. Each color has a dark and a light value: `--accent-<id>` in
the dark and the light block of `tokens.css`, and `html[data-accent]`
maps `--accent` to one of them, so the theme keeps working with every
color. `ACCENT_COLORS` in `components/_accent.ts` is the same table, for
the two places without the tokens (the loading screen on `/` and the
sign-in completion page, through `accentRules`); a unit test keeps them
equal and checks every pair against WCAG AA: the accent as text on
`--bg-0`, `--bg-1` and `--bg-2` (4.5:1), `--accent-fg` on the accent and
on the primary button's hover fill (4.5:1), the focus ring on each
background (3:1), and `--fg-0` on a poll's leading bar (4.5:1). It also
keeps every accent at least 15 CIEDE2000 from `--danger`, `--success` and
each other, so no color reads as an error or a boost: Red is a red-orange
in the dark theme and a crimson in the light one, Green is a lime. Use
`var(--accent)` for any new accent paint, never a color value, and
`var(--accent-fg)` for text on an accent fill. `startAccent`
(`components/_accent.ts`, from `app-main.ts`) follows a change on
/settings and in other tabs. `tests/e2e/accent.spec.ts` checks the first
frame in both themes.

**Default timeline**: Home, Local or Public. `/` forwards there (above), and
the sign-in completion page goes there for an account that chose one. Under
it, "Home stops at my last visit" (on by default) turns the end of Home
on or off ("Home ends", above).

**Keyboard**: the shortcuts are on by default; the box turns them off, at
once. Show keyboard shortcuts opens the help sheet.

## Shared controls

Use these instead of a hand-styled `<button>`. Each one wraps a real
`<button>` in its shadow root, so keyboard use and accessibility come from
the browser. Focus is delegated to that button, so the control is one tab
stop. `<caribou-tabs>` is the exception: it holds no button, and each of
its links is its own tab stop (see below). Import the module from the component that renders it; the import
registers the element on the server and the client alike.

| element | attributes | parts | custom properties |
|---|---|---|---|
| `<caribou-icon>` | `name` (a key of `ICONS` in `_icons.ts`), `filled` | — | `--caribou-icon-fill` |
| `<caribou-icon-button>` | `icon`, `label` (required), `pressed`, `disabled`, `soft-disabled`, `count`, `hint`, `description`, `variant` (`default`, `ghost`) | `button`, `icon`, `count` | `--caribou-icon-button-size`, `--caribou-icon-button-icon-size`, `--caribou-icon-button-pressed-fg` |
| `<caribou-button>` | `variant` (`primary`, `secondary`, `danger`), `type` (`button`, `submit`), `loading`, `disabled`, `pressed`, `label`, `hint` | `button`, `spinner` | `--caribou-button-size`, `--caribou-button-bg`, `--caribou-button-fg` |
| `<caribou-tabs>` | `label` (required), `fill` | `nav` | — |

- `<caribou-icon>` is always hidden from assistive tech, and is sized by
  `font-size` and coloured by `color`. An unknown name renders nothing.
- `<caribou-icon-button>`: `label` becomes the button's `aria-label`. It
  is not the tooltip: a `title` equal to the name is read again as the
  description. Set `hint` for a tooltip. `pressed` has three states: no attribute means it is not a
  toggle (no `aria-pressed`); `pressed="false"` is a toggle that is off;
  `pressed` or `pressed="true"` is on. Bind it as
  `pressed=${on ? 'true' : 'false'}`. The hit area is 2.25rem, 44px on a
  coarse pointer.
- `<caribou-icon-button>` for a control that is off but must still be
  heard (signed out, "Sign in to boost"): `soft-disabled` keeps it in the
  tab order with `aria-disabled` and swallows its clicks; `hint` is the
  tooltip; `description` is read after the name. It
  lives in the button's own shadow root, because an `aria-describedby` id
  in the caller's root cannot reach the inner button. `variant="ghost"` is
  borderless and muted, and fills the icon while pressed; the status card
  sets `--caribou-icon-button-pressed-fg: var(--success)` and
  `--caribou-icon-fill: none` on boost. The status card's actions are the
  first server-rendered use; `tests/e2e/status-card-hydration.spec.ts`
  hydrates them in CI.
- A native `<button>` is right in a few places: an item in a
  `<caribou-menu>` (the caller's light DOM, see below), and a toggle whose
  `aria-controls` names a region in the same root (the status card's Show
  more and Show), since an id cannot reach into a shared control's root.
  A media ALT badge (`popovertarget`) is the same case. The gif play
  toggle in `<caribou-status-media>` stays native too: the button is the
  video itself, and a shared control's box (border, fill, accent when
  pressed) would have to be undone around it.
- `<caribou-button>`: the label is the slotted text. `type="submit"` submits
  its form (through `ElementInternals`) the way a native submit button
  does: after every click listener has run, and not if one of them called
  `preventDefault()`. `loading` sets
  `aria-busy`, shows a spinner and swallows clicks, but keeps the button
  focusable; `disabled` takes it out of use.
- `<caribou-button pressed>` is a text toggle (a filter such as All or
  Mentions). `pressed` has the same three states as on
  `<caribou-icon-button>`; on, it takes the accent fill in any variant.
- `<caribou-button>`: `label` names the button when its text is too short
  to say what it does (the status card's "edited" mark is named "Edited
  2h ago. Show edit history"); `hint` is its tooltip. Both go on the inner
  button, since an `aria-label` or `title` on the host does not reach it.
- A disabled or loading control's host does not fire `click`, so a
  `@click` on the host is safe.
- `<caribou-button type="submit">` cannot submit a form without
  JavaScript. Its inner button is `type="button"` and the submit runs in a
  click listener; a native submit inside its shadow root would not reach
  the form either. A form that must work with JavaScript off (sign-out)
  keeps a native `<button type="submit">`. The sign-in picker uses the
  component because its form has no `action`: without JavaScript it has
  nowhere to go anyway.
- The host matches `:focus` but not `:focus-visible` when its inner button
  has focus. To style keyboard focus from outside, check
  `composedPath()[0].matches(':focus-visible')` on `focusin` (see the
  Follow button in `caribou-profile-header.ts`).

### `<caribou-tabs>`: tabs that are links

`<caribou-tabs label="Result type" fill>` with the tabs as child `<a href>`
elements. The profile tabs and the search tabs use it.

- Links, not an ARIA tablist: each tab is its own address, so it opens in
  a new tab, works with JavaScript off, and goes through Back and Forward.
  A tablist means a panel in the same page and arrow-key focus, which a
  link to another address does not have.
- The links stay in the caller's own root, slotted into a `<nav>` named
  by `label`. So the caller sets `aria-current="page"` on the active one
  and binds its click handler (`spaClick`, or its own).
- `fill` gives every tab the same width. Without it a tab is as wide as
  its text. On a narrow screen the row scrolls sideways; the page does
  not get wider. There is no scrollbar: a shadow at an edge shows that
  more tabs are that way, with JavaScript off too. Each tab is at least
  44px tall.
- WebKit (Safari's default) skips links on plain Tab; Option+Tab reaches
  them. An e2e test that tabs onto a tab presses `Alt+Tab` on WebKit.
- In Playwright, `getByRole('navigation').getByRole('link')` finds
  nothing: the links are the host's children in the DOM, not the shadow
  `<nav>`'s. Scope by the `caribou-tabs` element instead.

### `<caribou-menu>`: a small menu behind a button

`<caribou-menu icon="ellipsis" label="More">` with the items as children:
real links, and native forms where an item must work without JavaScript.
The phone nav bar uses it for More (Public, Bookmarks, Settings, Sign out).

- The panel is a native popover, and the trigger names it with
  `popovertarget`. The browser opens it, closes it on Escape or a press
  outside, and exposes its expanded state, with JavaScript off too.
- The trigger is a native `<button>` in the menu's own shadow root, not a
  `<caribou-icon-button>`: an id reference cannot reach into another
  element's shadow root. It is 44px square; `label` is its name.
- With JavaScript it also sets `aria-expanded`, focuses the first item on
  open, returns focus to the trigger when the menu closes from inside, and
  closes when an item is chosen or focus leaves it. A browser without the
  Popover API gets the same from a script fallback, but only with
  JavaScript on: an old browser with JavaScript off cannot open the menu,
  so on a phone its items are out of reach there.
- The panel is fixed above the viewport's bottom-right corner;
  `--caribou-menu-bottom` and `--caribou-menu-right` move it. It never grows
  past the viewport. With `anchored` it opens next to its trigger instead
  (below it, or above it low in the viewport), as in a post's menu.
  `focus()` focuses the trigger. Parts: `trigger`, `icon`, `panel`.
- The items are the caller's light DOM, so the caller styles them. An item
  that is also shown elsewhere at another width must be `display: none`
  there, so its name is in the accessibility tree once. In e2e, check that
  with `ariaSnapshot()`: `getByRole` still finds an item slotted into the
  closed panel.

## Bluesky sign-in endpoints

The browser OAuth client (`@atproto/oauth-client-browser`) needs two things
from this server (spec 5.2 and 10). Both are plain Nitro routes; neither
stores anything.

### `GET /oauth/client-metadata.json`

`server/routes/oauth/client-metadata.json.get.ts`, built by
`server/lib/bluesky-client-metadata.ts`.

- The origin comes from `PUBLIC_BASE_URL` only, never from the `Host`
  header. It is normalized with `new URL(value).origin`, so case and a
  default port do not matter. atproto requires an `https` `client_id`
  with no port. The one exception is a local host (`localhost`,
  `127.0.0.1`, `[::1]`), which may use `http` and any port, for local
  tests and the CI smoke job. Any other value (unset, `http` on a real
  host, a port, a path, a query, credentials) makes the route answer
  404: a guessed `client_id` is worse than none. Local dev does not need
  it; the SDK uses its loopback client there.
- `client_id` is `<origin>/oauth/client-metadata.json`, the exact URL the
  file is served from. `client_uri` is `<origin>`; `redirect_uris` is
  `["<origin>/signin/bluesky"]`.
- A public client: `token_endpoint_auth_method: "none"`, no `jwks`.
  `scope: "atproto transition:generic"`, `grant_types:
  ["authorization_code", "refresh_token"]`, `response_types: ["code"]`,
  `application_type: "web"`, `dpop_bound_access_tokens: true`,
  `client_name: "Caribou"`.
- `Cache-Control: public, max-age=300`. The file changes only with a deploy
  or a new `PUBLIC_BASE_URL`, and an authorization server caches it anyway.
- Health check: `scripts/verify-prod.mjs` fetches the file from the URL it
  probes and fails unless `client_id` equals that URL and `redirect_uris`
  is that origin's `/signin/bluesky`. The `smoke-image` job runs the
  container with `PUBLIC_BASE_URL=http://localhost:3000` so the same check
  runs before merge.

### `GET /xrpc/com.atproto.identity.resolveHandle?handle=`

`server/routes/xrpc/com.atproto.identity.resolveHandle.get.ts`, built by
`server/lib/handle-resolver.ts` and `server/lib/ssrf-guard.ts`. A browser
cannot read DNS TXT records, so the SDK's `handleResolver` points here.
The answer has the shape the SDK's `XrpcHandleResolver` reads:

- `200 {"did": "did:plc:…"}`, `Cache-Control: public, max-age=60`.
- `400 {"error":"InvalidRequest","message":"Unable to resolve handle"}`
  when neither lookup gives a DID. The SDK reads exactly this message as
  "no such handle".
- `400 {"error":"InvalidRequest","message":"Invalid handle"}` for a handle
  that fails the syntax check. No lookup is made.
- `429` over the rate limit, `503` when 16 lookups are already running.
  Every error is `no-store`.

The rules, in order. Each one has a test in
`server/lib/__tests__/ssrf-guard.test.ts` or
`server/lib/__tests__/handle-resolver.test.ts`.

1. **Handle syntax first.** The atproto handle grammar: labels of
   `[a-z0-9-]`, 1–63 characters, no leading or trailing hyphen, at least two
   labels, the last label starts with a letter, 253 characters at most.
   Lowercased before use. The reserved TLDs atproto refuses (`.alt`,
   `.arpa`, `.example`, `.internal`, `.invalid`, `.local`, `.localhost`,
   `.onion`, `.test`) are refused. An IP address is never a handle.
2. **DNS first.** TXT `_atproto.<handle>`. Exactly one distinct
   `did=<did>` value counts; none or two different ones count as no
   answer. A DNS answer wins: HTTPS is tried only when DNS gives none.
3. **Answer only a DID, by the atproto method rules.** The DNS value and
   the HTTPS body (trimmed) must be `did:plc:<24 base32 chars>` or
   `did:web:<host>`. The `did:web` host must pass rule 1 (syntax, no
   reserved TLD, not an IP address) and has no port: atproto allows a
   port only for `localhost`, which rule 1 already refuses. Anything else
   counts as no answer, on both the DNS and the HTTPS path.
4. **HTTPS only on port 443.** `https://<handle>/.well-known/atproto-did`,
   `GET`, no cookies, no credentials.
5. **Resolve once, vet every address.** The host is looked up once: A and
   AAAA records through a `dns.promises.Resolver`, which can be cancelled
   (not `dns.lookup`, which cannot). If **any** address is special, the whole
   lookup is refused; a host that mixes public and private addresses is not
   trusted. Special means, for IPv4: `0.0.0.0/8`, `10.0.0.0/8`,
   `100.64.0.0/10` (CGNAT, and Alibaba's metadata address), `127.0.0.0/8`,
   `169.254.0.0/16` (link-local, and the cloud metadata address
   `169.254.169.254`), `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`,
   `192.88.99.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`,
   `203.0.113.0/24`, `224.0.0.0/4` (multicast), `240.0.0.0/4` (reserved and
   broadcast). For IPv6 the rule is an allow list: only global unicast
   `2000::/3`, and inside it not `2001::/23` (IETF special use, Teredo),
   `2001:db8::/32` (documentation) or `2002::/16` (6to4). So loopback,
   unspecified, IPv4-mapped (`::ffff:0:0/96`), NAT64 (`64:ff9b::/96`),
   unique local (`fc00::/7`, and AWS's `fd00:ec2::254`), link-local and
   multicast are all refused.
6. **Connect to the vetted address only.** The request goes to that IP
   literal; the host name is used only for TLS (SNI and certificate check)
   and the `Host` header. There is no second DNS lookup, so a resolver that
   answers a public address to the check and a private one to the connect
   (DNS rebinding) cannot reach the private one. When the connection to one
   vetted address fails (refused, unreachable, timed out), the next vetted
   address is tried. An HTTP answer or a TLS failure is final. An address
   that does not answer at all gets 1.5 s while another one is left. Its
   connection is closed before anything is sent, and it is tried once more
   if no other address connects.
7. **Redirects are checked like the first hop.** At most 3. Each target must
   be `https:` on port 443 with no credentials. Its host name must pass all
   of rule 1 (syntax, no reserved TLD); an IP literal goes straight to the
   address check. Then rules 5 and 6 run again for it.
8. **Limits.** 3 s for the whole lookup (DNS, every hop and the body), 2 KB
   body (more is a failure, not a cut), at most 3 redirects, at most 16
   lookups at once (then 503), 30 requests per client IP per minute (then
   429). The client IP is the last `X-Forwarded-For` entry (the one the
   proxy in front of us added), else the socket address.
9. **Cache.** An answer is kept for 5 minutes (under the 10 the spec
   allows). A real "no answer" (no DID in DNS, and HTTPS answered without
   one or was refused by rules 4–7) is kept for 30 seconds. A null that
   came from the deadline or a passing error (a DNS server failure, a
   connection or TLS error) is not kept, so the next request tries again.
   At most 5,000 handles. The same handle asked twice at once makes one
   lookup.
10. **A lookup holds its slot until its work is over.** One of the 16
    slots is held until every DNS and HTTPS operation the lookup started
    has settled or been cancelled, not only until the answer is sent. At
    the deadline every running operation is cancelled (the DNS resolver's
    `cancel()`, the request's abort signal). The signal is checked before
    each phase (TXT, then the address lookup, then each connection), so no
    phase starts after the deadline.

## Counting visits

Off unless `UMAMI_URL` and `UMAMI_WEBSITE_ID` are set (docs/deploy.md). Umami's
own script never runs on a page: it would send each address, and an address
here names a person, a post or a search.

1. **What the browser sends.** `POST /api/visit` with the kind of page, and on
   the first page the kind of place the reader came from. Both are words from
   the lists in `components/_visit-kinds.ts`. The server refuses any other.
2. **What Umami gets** (`umamiEvent`): those words, the IP address without its
   last part (for the country), a user agent made again from known words
   (`plainUserAgent`; Umami saves the browser, the system and the device), and
   a code for the visitor. The browser's own request to `/api/visit` has no
   cookie and no `Referer`.
3. **The code** is an HMAC of the full IP address and that user agent. Its
   secret is in storage (`visits:secret`) and is replaced each calendar month,
   UTC. One server process is assumed: two could each make a secret. So one person counts once in a month, as long as their connection and
   browser stay the same.
4. **Not counted:** a reader who turned it off (`caribou.visits` is `off`), a
   browser that sends Do Not Track or Global Privacy Control, one that blocks
   storage, one that a program drives, sign-in steps and unknown addresses.
5. **The words must stay true.** A change here also changes `pages/privacy.ts`
   and `caribou-visit-note.ts`.

## Security headers

`server/lib/security-headers.ts` has the values.

- **Every response** gets `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin` and
  `Content-Security-Policy: frame-ancestors 'self'`
  (`server/plugins/security-headers.ts`). A route that sets one itself wins:
  the sign-in callback and `/signin/bluesky` are stricter. `'self'` and not
  `'none'`: Caribou may show its own pages inside a page later. No other site
  can frame it. An error answer gets them too, with `Cache-Control:
  no-cache`: h3 drops the normal headers when a handler throws, so the plugin
  also sets `event.res.errHeaders`. A cookie or header that an error answer of
  yours needs goes there as well. One answer has none of them: the short 400
  that h3 gives for an address with a broken `%` code.
- **`Strict-Transport-Security`** is sent only when `PUBLIC_BASE_URL` is
  https: 30 days, for this host name only. It has no `includeSubDomains` and
  no `preload`, since the other names of the domain belong to the operator.
- **Pages** (HTML and page data) are `Cache-Control: private, no-cache`,
  because they vary by the instance cookie.
- **The page policy is report-only** (`PAGE_CSP`). The browser reports a
  violation in its console and as a `securitypolicyviolation` event; it stops
  nothing, and nothing is sent anywhere. Inline scripts are allowed by hash, so
  a new head script must be added to the list in that file. Images, media and
  requests may go to any https host: a reader's server can be any host.
  `tests/e2e/security-headers.spec.ts` fails on a report.
  Every route that answers with HTML calls `setPagePolicy`.
- **No address for reports**, on purpose: a report has the address of the page
  that a reader is on. WebKit prints an error about that on every page. Specs
  listen with `onConsoleError` (`tests/e2e/_console.ts`), which drops that one
  message and no other.

## Requests to other servers

The server asks other servers for page data and for sign-in. A visitor picks
most of those servers, in an address (`/@name@host`) or in the sign-in form.
So every request goes through `server/lib/upstream-fetch.ts`; never call
`fetch` on a host that a visitor can name.

1. **The name first.** `normalizeHost` gives one spelling (lower case,
   punycode for an IDN, no dot at the end) and refuses anything that is not a
   public host name (rule 1 of "Bluesky sign-in endpoints"): an IP address, a
   port, a reserved TLD. A profile address with such a host is a 404. The
   sign-in form gets a 400, and nothing is stored.
2. **Then the address.** `fetchUpstream` connects through
   `server/lib/ssrf-guard.ts`: rules 4 to 7 of "Bluesky sign-in endpoints"
   (HTTPS on port 443, one lookup, public addresses only, every redirect
   checked the same way).
3. **Redirects.** Page data follows at most 3, so an account domain can send
   the server on to its real host. A request that carries a body or a
   credential (all of sign-in) follows **none**, not even on the same host:
   `guardedRequest` decides that by itself, so a client secret, a code or a
   token goes only to the host it is for. A redirect there is a failure.
4. **Limits.** 5 s for each page data request and 10 s for each sign-in
   request, from the DNS lookup to the last byte. 2 MB of body after
   decompression; more is a failure, not a cut. The body of an answer that is
   not a 2xx is not read, so it cannot hide a 401 or a redirect. Only the
   check of an app registration asks for it (`errorBody`); one that cannot be
   read is empty there.
5. **Errors stay here.** `pageError` logs the reason (no query string, no
   answer text) and gives the page a fixed message. Sign-in answers a plain
   502. A 401 or a 403 keeps its own path ("A refused remote profile"), and
   so does a feed's 422 ("A feed that needs a sign-in").
6. **The cache of answers** (`server/lib/upstream-cache.ts`) keeps at most
   5,000 answers and 32 M characters of JSON text. The least used go first,
   and each one leaves the memory when its time is over.
7. **The AppView** is the operator's choice (`BLUESKY_PUBLIC_APPVIEW`), so
   `fetchFixedHost` has no address check. It has the same limits and takes a
   redirect as an error. Use it for nothing else.

No setting turns the check off. Unit tests replace the two network ends
(`tests/unit/_guard-over-fetch.ts`). A spec's own server gets
`tests/e2e/fixtures/_fake-hosts.mjs`, which replaces Node's DNS and HTTPS for
named hosts.

## Status codes

`server/lib/page-status.ts` sets the status of a page from its page data, in
one place.

- **404**: no page has the address (`pages/[...notfound].ts`, in the app
  shell with a link to Home), the address is not well formed, or every
  server that was asked for the account or post says that it is not there. A
  crawler may drop a page after a 404, so a timeout, a refusal, a malformed
  answer or a failed later request (the posts of a profile) is not one.
- **502**: the other server did not answer, or answered with an error.
- **200**: all else. That includes a page that the browser can still fill
  (`refused`, `deferred`, `auth-required`).
- **JSON is always 200.** A client-side navigation asks for the page data
  alone, and the router drops the body of a failed answer.

A private post answers 404 to the server, which has no token. The page still
loads, and the reader's browser then reads the post with their token.
A missing address under `/_litro/`, `/api/` and the like gets a short text and
no page.

## Tests

- Component: happy-dom. Create the element, append it, `await el.updateComplete`,
  query `el.shadowRoot`.
  When the element sets state in `firstUpdated`, one await is not enough: it
  resolves `false` before the second render. Loop instead:
  `while (!(await el.updateComplete)) {}`.
- Put every `${child}` binding inside an element. happy-dom drops a child
  binding that sits at the top level of a template, with no error, so
  ``html`<ul>…</ul>${more}` `` renders no `more` in a component test. Browsers
  and SSR are fine; wrap it: ``html`<div><ul>…</ul>${more}</div>` ``.
- SSR: put `// @vitest-environment node` on the first line and use `ssr()` from
  `tests/integration/_ssr.ts`.
- A test that sends a `Cookie` header to a spawned server also needs the node
  environment — happy-dom strips that header from `fetch`.
- An e2e spec that seeds a session imports `test` and `expect` from
  `tests/e2e/_fixtures.ts`, not `@playwright/test`. A signed-in page asks for
  notifications at once (the unread badge); the fixture answers that with an
  empty list, and a spec's own `page.route` still wins.
- `*.mobile.spec.ts` runs only in the `mobile-webkit` Playwright project
  (iPhone 15: touch, bottom nav bar), locally and in CI. It needs WebKit:
  `pnpm exec playwright install webkit`.

### Real-upstream e2e specs

`public-timeline.spec.ts` and `no-js-public-timeline.spec.ts` load `/local` and
`/public` with a `caribou.instance=fosstodon.org` cookie, and the server
fetches the real timeline from that instance. They are skipped when `CI` is
set. Locally they need one thing the other specs do not.

The server trusts the instance cookie only when its storage holds an OAuth app
registration for that host — any key under `apps:fosstodon.org:`. A fresh
checkout has none, so the pages render the sign-in placeholder and every one
of these specs fails with "no `caribou-status-card`". Seed a registration in a
storage directory of its own, so a real one in `.data/` is left alone, and
start the server on it. From `apps/caribou`:

```
pnpm build
mkdir -p .data/e2e/apps/fosstodon.org
echo '{"client_id":"e2e","client_secret":"e2e","vapid_key":"e2e","registered_at":1}' \
  > .data/e2e/apps/fosstodon.org/e2e-seed
PORT=4312 STORAGE_DIR=.data/e2e node dist/server/server/index.mjs &
E2E_BASE_URL=http://localhost:4312 pnpm test:e2e
```

`.data/` is ignored by git. The seed only opens the cookie gate; the specs
never sign in, so the dummy credentials are never sent anywhere.
`tests/integration/ssr-list-paint.test.ts` covers the same path in vitest: it
starts its own server and seeds its own storage, and needs only the build.

### Bluesky session diagnostics (#284)

1. Settings → Accounts shows the latest local Bluesky session-end diagnostic
   as selectable plain text, including its time, safe error class/message,
   HTTP status, online state and tab visibility. It is readable even while
   a Mastodon account is active or the Bluesky account is expired.
2. Read diagnostics only after the first render; server HTML and the first
   client render stay equal. Refresh the text on a local end or a storage
   event from another tab. The log holds at most 20 entries in localStorage
   and contains no tokens, DIDs, handles or raw server error text.
3. A temporary Bluesky fetch or refresh failure leaves the account signed in
   and can be retried. The SDK's lock serializes refresh across tabs.
   Mastodon session behavior stays the same.

### Layout and target sizes (#291)

1. At 320px, post actions wrap inside the viewport on both networks,
   including content warnings and large counts. Phone targets stay 44px.
2. Anchored menus stay at least 8px inside the visible viewport on both
   sides, including after resize, scrolling and visual-viewport changes.
   Long labels wrap; compose media-label buttons have 44px hit heights.
3. Blog article links have real anchor hit areas at least 44px tall, with
   normal links and SPA navigation preserved.
4. Attachment ALT buttons have at least 24px hit areas, or 44px on coarse
   pointers. ALT opens the description; the neighboring image still opens
   its viewer, which also shows that description. Image ALT size is an
   advisory improvement; GIF, video, audio and file badges share the rule.
5. Layout uses CSS and menu placement runs only after opening. The server
   render and first client render stay equal in both themes.
