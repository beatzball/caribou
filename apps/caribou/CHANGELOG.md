# caribou-app

## 0.28.0

### Minor Changes

- [#550](https://github.com/beatzball/caribou/pull/550) [`9fac92a`](https://github.com/beatzball/caribou/commit/9fac92a140f568daa03ccbaffc623ec657e840ea) Thanks [@beatzball](https://github.com/beatzball)! - Caribou runs on Litro 0.20.1, with Nitro v3 and h3 v2 under it. The app needs Node 22.22.0 or newer.
  - Pages, sign-in and the API answer as before. An error answer has the same security headers as every other answer, and `cache-control: no-cache`.
  - The JSON body of an error has `status` and `statusText` in place of `statusCode` and `statusMessage`.
  - The time that a stopping server gives to open requests is now `SERVER_SHUTDOWN_TIMEOUT`, in seconds. The image sets 30, as before.
  - An address with a broken `%` code gets a short 400 answer, not a page.

## 0.27.0

### Minor Changes

- [#546](https://github.com/beatzball/caribou/pull/546) [`85c2653`](https://github.com/beatzball/caribou/commit/85c2653e86704e47c87db3c03f5dcef5d9154b6b) Thanks [@beatzball](https://github.com/beatzball)! - Pages start more smoothly. The page that the server sends stays on the screen when the app starts. Before, the browser made the page a second time and put the copy in its place. The public files are smaller too: code that only the server runs is no longer in them.

## 0.26.0

### Minor Changes

- [#543](https://github.com/beatzball/caribou/pull/543) [`f407a5d`](https://github.com/beatzball/caribou/commit/f407a5df9599b747977b77c5c097db7d78ce725f) Thanks [@beatzball](https://github.com/beatzball)! - The number on top of Home goes down as you read: "8 of 20 posts left". It stays down after a reload, and no post moves or goes away.

### Patch Changes

- Updated dependencies [[`f407a5d`](https://github.com/beatzball/caribou/commit/f407a5df9599b747977b77c5c097db7d78ce725f)]:
  - @beatzball/caribou-state@0.9.0
  - @beatzball/caribou-bluesky-client@0.4.0

## 0.25.0

### Minor Changes

- [#541](https://github.com/beatzball/caribou/pull/541) [`a1f6a60`](https://github.com/beatzball/caribou/commit/a1f6a60d93cfd42060522a44c828d76f4dc0d4a5) Thanks [@beatzball](https://github.com/beatzball)! - Home now counts the posts since your last visit, so the number no longer stays at "At least 400". "Oldest first" also works after a long time away: it starts up to 400 posts back. "Start from today" is offered again on each new day.

### Patch Changes

- Updated dependencies [[`a1f6a60`](https://github.com/beatzball/caribou/commit/a1f6a60d93cfd42060522a44c828d76f4dc0d4a5)]:
  - @beatzball/caribou-state@0.8.0
  - @beatzball/caribou-bluesky-client@0.4.0

## 0.24.1

### Patch Changes

- [#537](https://github.com/beatzball/caribou/pull/537) [`2cb0742`](https://github.com/beatzball/caribou/commit/2cb0742a896f2bb370811fba69b511ab9cd33103) Thanks [@beatzball](https://github.com/beatzball)! - The front page no longer puts the cursor in the sign-in field by itself when nobody is signed in. On a phone that opened the keyboard over the page.

## 0.24.0

### Minor Changes

- [#534](https://github.com/beatzball/caribou/pull/534) [`7764c8e`](https://github.com/beatzball/caribou/commit/7764c8e2f6071c8f701b28cd19a14b9c10f10eaa) Thanks [@beatzball](https://github.com/beatzball)! - Caribou can count visits with an Umami server, without cookies. It never sends whose profile, which post or what search a reader opened. A small note says so once, and Settings has a switch to turn it off. It is off until the operator sets it up.

## 0.23.0

### Minor Changes

- [#532](https://github.com/beatzball/caribou/pull/532) [`53da4ee`](https://github.com/beatzball/caribou/commit/53da4eee1d74ea4505d8d14482bbeca5584b5b7d) Thanks [@beatzball](https://github.com/beatzball)! - The privacy page says in plain words what stays in your browser, what the server does, and which cookies Caribou has. The front page links to it.

## 0.22.0

### Minor Changes

- [#527](https://github.com/beatzball/caribou/pull/527) [`2063557`](https://github.com/beatzball/caribou/commit/2063557b534a21ffd034022071f2df9117d1cdc3) Thanks [@beatzball](https://github.com/beatzball)! - The scene on the front page is calm. The caribou stand still, light walks through the aurora, and now and then a shooting star or some birds fly over. One or two caribou look up at them.

- [#524](https://github.com/beatzball/caribou/pull/524) [`c318742`](https://github.com/beatzball/caribou/commit/c31874235566cdc0e38598413dd28931f264aab7) Thanks [@beatzball](https://github.com/beatzball)! - The sign-in is one field with an arrow button in it. The arrow lights up when you type. On the front page it stands under the headline, with no box around it.

## 0.21.0

### Minor Changes

- [#520](https://github.com/beatzball/caribou/pull/520) [`6647c08`](https://github.com/beatzball/caribou/commit/6647c0862a0db3a0e4e1b180dda25dfc85250370) Thanks [@beatzball](https://github.com/beatzball)! - Signed-out pages follow the light or dark setting of the visitor's system. A theme that the reader chose on this device stays, also after a sign-out.

## 0.20.0

### Minor Changes

- [#475](https://github.com/beatzball/caribou/pull/475) [`22ddf4b`](https://github.com/beatzball/caribou/commit/22ddf4ba8c678b2bd1dc941baaf49d9f695a61f0) Thanks [@beatzball](https://github.com/beatzball)! - The account menu is now at the top left, with the network in words, the handle and the server. Bluesky avatars are round and Mastodon avatars are square. The send button names the network, as in "Post on Bluesky". The version and the links are in a small footer in the left bar.

- [#501](https://github.com/beatzball/caribou/pull/501) [`a3448ed`](https://github.com/beatzball/caribou/commit/a3448ed6a643443294da941ec1a0a4f927fc75a6) Thanks [@beatzball](https://github.com/beatzball)! - The front page shows up to six popular public posts below the sign-in, from Bluesky's Discover feed and, when `FRONT_PAGE_SERVER` is set, from a Mastodon server. It leaves out posts with a warning or a label, and authors who asked not to be shown.

- [#510](https://github.com/beatzball/caribou/pull/510) [`c13dfe8`](https://github.com/beatzball/caribou/commit/c13dfe8f26e6124db3816a27143c90291ab04372) Thanks [@beatzball](https://github.com/beatzball)! - The front page has a drawn scene with the sign-in on it: a herd that walks past a ridge. A Stop motion button holds it still, also on later visits, and it never moves for readers who ask for reduced motion.

- [#482](https://github.com/beatzball/caribou/pull/482) [`4f36a60`](https://github.com/beatzball/caribou/commit/4f36a60b606647bd55a653f42f3c7f8fce00891a) Thanks [@beatzball](https://github.com/beatzball)! - Home tells you how many posts are new since you last caught up, from how many people, and about how long they take to read. It ends there: "That is all of it". Older posts wait behind a button, and "Start from today" skips what you missed. Settings has a switch to turn it off.

- [#512](https://github.com/beatzball/caribou/pull/512) [`e3abe11`](https://github.com/beatzball/caribou/commit/e3abe11f103cfdb06be39694719af1331f021dbb) Thanks [@beatzball](https://github.com/beatzball)! - Home has an "Oldest first" choice: it starts where you left off and goes on to the newest post. It is off by default, and each account remembers it.

- [#504](https://github.com/beatzball/caribou/pull/504) [`12d793e`](https://github.com/beatzball/caribou/commit/12d793e52de51956779b05f66d2e2a393adc3169) Thanks [@beatzball](https://github.com/beatzball)! - On a wide screen, a line of hoof prints beside Home shows when the posts came. Click it, drag it or use the arrow keys to go to a post.

- [#499](https://github.com/beatzball/caribou/pull/499) [`d463cf4`](https://github.com/beatzball/caribou/commit/d463cf44a832342fa32416e6c48876297afc1edb) Thanks [@beatzball](https://github.com/beatzball)! - On a wide screen, the side bar of a thread lists the people in the conversation and how many posts each one wrote. Choose a person to find their posts: the others are dimmed but stay readable. Choose again, or press Escape, to end it. When replies can be missing, it says so.

- [#492](https://github.com/beatzball/caribou/pull/492) [`fc23d58`](https://github.com/beatzball/caribou/commit/fc23d5854445f451516df107094c694ed2280211) Thanks [@beatzball](https://github.com/beatzball)! - New sign-ins to the same Mastodon account share one sign-in, also when they are weeks apart, so "Sign out on all devices" ends more of them at once. A sign-in also recovers sooner when your server has forgotten Caribou.

- [#485](https://github.com/beatzball/caribou/pull/485) [`a9cdcea`](https://github.com/beatzball/caribou/commit/a9cdceaf6f1c4b50efe7bfcc512c3995a7f525f8) Thanks [@beatzball](https://github.com/beatzball)! - Sign in with one field for both networks. Type `@name@server`, the name of your server, or your Bluesky handle, and Caribou says where you go next. When a name can be both, it checks once, and asks you if that does not tell. Without JavaScript the page now says that sign-in needs it.

- [#517](https://github.com/beatzball/caribou/pull/517) [`41381ff`](https://github.com/beatzball/caribou/commit/41381fff3ba7211e918649c25e1520ca051d2b12) Thanks [@beatzball](https://github.com/beatzball)! - Write a private note about the writer of a post, in the side bar or in the "About the writer" sheet. With Mastodon it is saved with your account on your own server, so other apps show it too. Bluesky has no private notes, so there it stays in this browser until you sign out. It saves while you type. A save that fails keeps your text, and the browser asks before it leaves a page with text that is not saved.

  The panel about a writer: it stays when the replies of a thread cannot load, it comes into view under a long list of people, your own posts have "About the writer" too, and "Followed by" no longer names a person you muted or blocked.

- [#496](https://github.com/beatzball/caribou/pull/496) [`180171c`](https://github.com/beatzball/caribou/commit/180171c29390f99c92885998692ed97d09f84553) Thanks [@beatzball](https://github.com/beatzball)! - Home, lists, Local and Public say when there are no posts for 3 hours or more, in a quiet line between two posts. The end of Home has a picture.

- [#477](https://github.com/beatzball/caribou/pull/477) [`e222a0a`](https://github.com/beatzball/caribou/commit/e222a0aace388c8dd827a1c094d9eb22f4b75aeb) Thanks [@beatzball](https://github.com/beatzball)! - Settings has "Sign out on all devices" for each Mastodon account. It ends the sign-in at your server, so every browser that shares it is signed out. It also links to the page of your server where you can end every sign-in.

- [#479](https://github.com/beatzball/caribou/pull/479) [`7dfbe20`](https://github.com/beatzball/caribou/commit/7dfbe20b07f93cb1c25d929fede9e70bfee9bef2) Thanks [@beatzball](https://github.com/beatzball)! - An empty Home, no notifications, a search with no result, a wrong address and "This page could not load" now have a picture: caribou in the snow, at night in the dark theme and by day in the light one. An empty Home says how to fill it, with a link to find people. A shared link to Caribou shows a wide picture of the herd in place of the logo.

- [#507](https://github.com/beatzball/caribou/pull/507) [`0bef353`](https://github.com/beatzball/caribou/commit/0bef353ce3550a76925f553b90897cfb7f8a0aab) Thanks [@beatzball](https://github.com/beatzball)! - The side bar tells you about the writer of a post you choose: their bio, if you follow each other, and people you follow who follow them. Click the edge of a post, press `j` or `k`, or use "About the writer" in the post's More menu. A thread shows the writer of its main post. On a phone, "About the writer" opens a sheet. The list of people in a conversation shows the handle when two people have the same name, and it no longer moves while the page starts.

### Patch Changes

- [#516](https://github.com/beatzball/caribou/pull/516) [`dc0fba0`](https://github.com/beatzball/caribou/commit/dc0fba01427870fcb41af945805cd25c21a0f330) Thanks [@beatzball](https://github.com/beatzball)! - Home no longer says "That is all of it" before all new posts showed when the whole feed is short.

- Updated dependencies [[`a9cdcea`](https://github.com/beatzball/caribou/commit/a9cdceaf6f1c4b50efe7bfcc512c3995a7f525f8), [`4f36a60`](https://github.com/beatzball/caribou/commit/4f36a60b606647bd55a653f42f3c7f8fce00891a), [`e3abe11`](https://github.com/beatzball/caribou/commit/e3abe11f103cfdb06be39694719af1331f021dbb), [`41381ff`](https://github.com/beatzball/caribou/commit/41381fff3ba7211e918649c25e1520ca051d2b12), [`41381ff`](https://github.com/beatzball/caribou/commit/41381fff3ba7211e918649c25e1520ca051d2b12), [`a3448ed`](https://github.com/beatzball/caribou/commit/a3448ed6a643443294da941ec1a0a4f927fc75a6), [`e222a0a`](https://github.com/beatzball/caribou/commit/e222a0aace388c8dd827a1c094d9eb22f4b75aeb), [`0bef353`](https://github.com/beatzball/caribou/commit/0bef353ce3550a76925f553b90897cfb7f8a0aab), [`0bef353`](https://github.com/beatzball/caribou/commit/0bef353ce3550a76925f553b90897cfb7f8a0aab)]:
  - @beatzball/caribou-bluesky-client@0.4.0
  - @beatzball/caribou-state@0.7.0
  - @beatzball/caribou-mastodon-client@0.7.0

## 0.19.0

### Minor Changes

- [#431](https://github.com/beatzball/caribou/pull/431) [`c2651a7`](https://github.com/beatzball/caribou/commit/c2651a7635c7fd3ad863dadb8c645f251b4aaaa6) Thanks [@beatzball](https://github.com/beatzball)! - The follower and following counts on a profile open lists of those accounts, on Mastodon and Bluesky, signed in or not.

- [#449](https://github.com/beatzball/caribou/pull/449) [`c348da7`](https://github.com/beatzball/caribou/commit/c348da703cdcb1692ea0562747689a9501177211) Thanks [@beatzball](https://github.com/beatzball)! - A shared link shows the page's own title, text and picture. Hidden, covered and private content stays out. Pages have a canonical link, and there is a `robots.txt`.

- [#467](https://github.com/beatzball/caribou/pull/467) [`8e858cb`](https://github.com/beatzball/caribou/commit/8e858cb90c24808351fe6eb91d6804d5a7740435) Thanks [@beatzball](https://github.com/beatzball)! - When you sign out in one tab, the other tabs that show that account leave it too. Settings lists the drafts and settings of accounts whose sign-in ended by itself, and you can delete them.

- [#437](https://github.com/beatzball/caribou/pull/437) [`3340609`](https://github.com/beatzball/caribou/commit/33406095540001b9d5eaa3f4e5b6ec8080729af8) Thanks [@beatzball](https://github.com/beatzball)! - A profile shows its pinned posts first on the Posts tab, marked "Pinned", on Mastodon and Bluesky.

- [#463](https://github.com/beatzball/caribou/pull/463) [`bca1d1b`](https://github.com/beatzball/caribou/commit/bca1d1bacd8196979b6626744a8de800b3e7ca37) Thanks [@beatzball](https://github.com/beatzball)! - Report a post or an account, from the More menu. The dialog says where the report goes before you send it.

- [#450](https://github.com/beatzball/caribou/pull/450) [`3c3209c`](https://github.com/beatzball/caribou/commit/3c3209c79132d656cab6d0c0d6d225c327783a49) Thanks [@beatzball](https://github.com/beatzball)! - A tap or a click on the text of a post opens its thread. Ctrl, Cmd or the middle button opens it in a new tab. Links, buttons, media, polls and selected text keep their own meaning.

### Patch Changes

- [#426](https://github.com/beatzball/caribou/pull/426) [`9ad026c`](https://github.com/beatzball/caribou/commit/9ad026cc90f1157ad29f1e079065e9f5df960b8e) Thanks [@beatzball](https://github.com/beatzball)! - Load the compose dialog only when it is needed. Signed-out readers no longer download it. For signed-in readers it loads when the page is idle, and an early press on New post or Reply still opens it.

- [#460](https://github.com/beatzball/caribou/pull/460) [`0c887c5`](https://github.com/beatzball/caribou/commit/0c887c5cd882e61f5155fa8d0ad99bc9be142d47) Thanks [@beatzball](https://github.com/beatzball)! - The Home icon, the theme and the start page agree with the app when a stored account entry is damaged, so they do not change after the page loads. The sign-in error banner is easier to read in the light theme.

- [#448](https://github.com/beatzball/caribou/pull/448) [`f50e543`](https://github.com/beatzball/caribou/commit/f50e5438cd3268900f3563113485f1045f03ee22) Thanks [@beatzball](https://github.com/beatzball)! - Newer versions of the package that cleans posts and profiles from other servers (DOMPurify), of Lit, and of the build tools.

- [#458](https://github.com/beatzball/caribou/pull/458) [`1bd253c`](https://github.com/beatzball/caribou/commit/1bd253c634b4cda581632ac91c996e80166bee64) Thanks [@beatzball](https://github.com/beatzball)! - A Local, Public or tag page from a server that is not yours no longer shares its posts with your own timelines. "Older posts" on such a page opens the next page from the same server.

- [#419](https://github.com/beatzball/caribou/pull/419) [`5aa1997`](https://github.com/beatzball/caribou/commit/5aa1997caa279e660e20f484630c0bf5a5caa949) Thanks [@beatzball](https://github.com/beatzball)! - Update Litro to 0.18.1. Litro now gives the app script its versioned address, so Caribou's own code for that is gone.

- [#468](https://github.com/beatzball/caribou/pull/468) [`940148c`](https://github.com/beatzball/caribou/commit/940148cfafaf8cde36c548930b1de8c5f8c7b110) Thanks [@beatzball](https://github.com/beatzball)! - A wrong address now shows a "Page not found" page with the navigation and a link to Home, also on a phone. Profiles and posts that do not exist answer with a 404 status, and a server that cannot be read gives a 502. An address with a slash at its end works.

- [#454](https://github.com/beatzball/caribou/pull/454) [`27be6d4`](https://github.com/beatzball/caribou/commit/27be6d46824b6efd3d76385eb3c50974bc836d62) Thanks [@beatzball](https://github.com/beatzball)! - When a page cannot load, for example offline, Caribou now says so and shows a Retry button. Before, the old page stayed on screen under the new address and title.

- [#444](https://github.com/beatzball/caribou/pull/444) [`d9624c2`](https://github.com/beatzball/caribou/commit/d9624c21c2b3f961af1b1f13f7f33789f00e951d) Thanks [@beatzball](https://github.com/beatzball)! - A reply you send from a thread page now shows in the thread, after the last reply.

- [#441](https://github.com/beatzball/caribou/pull/441) [`9c14933`](https://github.com/beatzball/caribou/commit/9c14933c8df5a601eee79d3f169edd00f734d4b4) Thanks [@beatzball](https://github.com/beatzball)! - A tap or a click is no longer lost when the next page appears between the press and the release. This now covers every page change, and Space on a button.

- [#414](https://github.com/beatzball/caribou/pull/414) [`1c2f43c`](https://github.com/beatzball/caribou/commit/1c2f43cc5ec74a658a0880799a6d68bca0b8f395) Thanks [@beatzball](https://github.com/beatzball)! - A profile with no posts says so, and a page of posts that fails to load shows the error and a Retry button.

- [#452](https://github.com/beatzball/caribou/pull/452) [`1e5e212`](https://github.com/beatzball/caribou/commit/1e5e212ff598a4fe1d3cd28dbcaf1f20cdf86219) Thanks [@beatzball](https://github.com/beatzball)! - A feed that a server refuses: the loading screen stays until your own timeline has loaded. When the server gives no reason (a 401 or a 403), the page no longer says that the feed is only for people who are signed in, and the server log gets a line.

- [#430](https://github.com/beatzball/caribou/pull/430) [`390f8d2`](https://github.com/beatzball/caribou/commit/390f8d251657b4ee4a6c6dad483d31920c891780) Thanks [@beatzball](https://github.com/beatzball)! - Caribou sends security headers. Other sites cannot show Caribou inside a frame, and a shared cache never keeps a page. A stricter content policy runs in report-only mode, so it blocks nothing yet.

- [#421](https://github.com/beatzball/caribou/pull/421) [`4bc5287`](https://github.com/beatzball/caribou/commit/4bc5287304720b29ca8bd147755a620cdea3f721) Thanks [@beatzball](https://github.com/beatzball)! - The server is steadier. When a server has several addresses and the first one does not answer, the next one is tried after 1.5 seconds. The cache of answers from other servers has a size limit, and old answers leave the memory. Sign-ins that nobody finished are removed from the disk, and one address can start at most 30 sign-ins per minute.

- [#440](https://github.com/beatzball/caribou/pull/440) [`2f3b983`](https://github.com/beatzball/caribou/commit/2f3b9834fc651e1be7b8148c089deecdb454c60b) Thanks [@beatzball](https://github.com/beatzball)! - A post opens sooner when your home server is slow or down: after 1 second Caribou also asks the author's server for the public copy.

- [#435](https://github.com/beatzball/caribou/pull/435) [`7fb3d0b`](https://github.com/beatzball/caribou/commit/7fb3d0b9de156410b7fbfbe51ea20d53f4311210) Thanks [@beatzball](https://github.com/beatzball)! - Thread page: Retry now ends as soon as the part that failed has answered, even when the other part is slow. Going back to a private post reads it again, so a deleted post says that it is not available. The tab title of a Bluesky thread follows a change of your moderation settings.

- Updated dependencies [[`1c2f43c`](https://github.com/beatzball/caribou/commit/1c2f43cc5ec74a658a0880799a6d68bca0b8f395), [`0c887c5`](https://github.com/beatzball/caribou/commit/0c887c5cd882e61f5155fa8d0ad99bc9be142d47), [`0c887c5`](https://github.com/beatzball/caribou/commit/0c887c5cd882e61f5155fa8d0ad99bc9be142d47), [`f50e543`](https://github.com/beatzball/caribou/commit/f50e5438cd3268900f3563113485f1045f03ee22), [`f50e543`](https://github.com/beatzball/caribou/commit/f50e5438cd3268900f3563113485f1045f03ee22), [`c2651a7`](https://github.com/beatzball/caribou/commit/c2651a7635c7fd3ad863dadb8c645f251b4aaaa6), [`c2651a7`](https://github.com/beatzball/caribou/commit/c2651a7635c7fd3ad863dadb8c645f251b4aaaa6), [`c2651a7`](https://github.com/beatzball/caribou/commit/c2651a7635c7fd3ad863dadb8c645f251b4aaaa6), [`8e858cb`](https://github.com/beatzball/caribou/commit/8e858cb90c24808351fe6eb91d6804d5a7740435), [`3340609`](https://github.com/beatzball/caribou/commit/33406095540001b9d5eaa3f4e5b6ec8080729af8), [`3340609`](https://github.com/beatzball/caribou/commit/33406095540001b9d5eaa3f4e5b6ec8080729af8), [`3340609`](https://github.com/beatzball/caribou/commit/33406095540001b9d5eaa3f4e5b6ec8080729af8), [`d9624c2`](https://github.com/beatzball/caribou/commit/d9624c21c2b3f961af1b1f13f7f33789f00e951d), [`1c2f43c`](https://github.com/beatzball/caribou/commit/1c2f43cc5ec74a658a0880799a6d68bca0b8f395), [`bca1d1b`](https://github.com/beatzball/caribou/commit/bca1d1bacd8196979b6626744a8de800b3e7ca37), [`bca1d1b`](https://github.com/beatzball/caribou/commit/bca1d1bacd8196979b6626744a8de800b3e7ca37), [`d9624c2`](https://github.com/beatzball/caribou/commit/d9624c21c2b3f961af1b1f13f7f33789f00e951d), [`940148c`](https://github.com/beatzball/caribou/commit/940148cfafaf8cde36c548930b1de8c5f8c7b110), [`7fb3d0b`](https://github.com/beatzball/caribou/commit/7fb3d0b9de156410b7fbfbe51ea20d53f4311210), [`1bd253c`](https://github.com/beatzball/caribou/commit/1bd253c634b4cda581632ac91c996e80166bee64)]:
  - @beatzball/caribou-bluesky-client@0.3.0
  - @beatzball/caribou-state@0.6.0
  - @beatzball/caribou-design-tokens@0.4.1
  - @beatzball/caribou-mastodon-client@0.6.0

## 0.18.0

### Minor Changes

- [#401](https://github.com/beatzball/caribou/pull/401) [`33efdad`](https://github.com/beatzball/caribou/commit/33efdadae9e597bc9afc45de0de2324c31110774) Thanks [@beatzball](https://github.com/beatzball)! - The post menu has "Copy link", and "Share" where the device has it. It works signed in or out.

### Patch Changes

- [#388](https://github.com/beatzball/caribou/pull/388) [`b0386a1`](https://github.com/beatzball/caribou/commit/b0386a1362a10a352a2301a40b621c7b6ccda8b6) Thanks [@beatzball](https://github.com/beatzball)! - Small Bluesky avatars now download as thumbnails. The profile header still loads the sharp one.

- [#396](https://github.com/beatzball/caribou/pull/396) [`ecd7430`](https://github.com/beatzball/caribou/commit/ecd74308c2a8e7a30e33e40f72535ef150954da5) Thanks [@beatzball](https://github.com/beatzball)! - Local, Public and tag pages now work for servers that give these feeds only to signed-in people. With an account on Mastodon active, the browser loads the feed itself. Signed out, the page says that the server needs a sign-in. Retry on these pages now loads the page again; before, it did nothing.

- [#390](https://github.com/beatzball/caribou/pull/390) [`3f1dbb5`](https://github.com/beatzball/caribou/commit/3f1dbb56fb53895c7ba633566dd3b2d82fc462ec) Thanks [@beatzball](https://github.com/beatzball)! - Home, Local, Public, tags and lists no longer lose posts when many arrive between two checks. When there are too many to read at once, the banner says "Many new posts" and shows the newest ones.

- [#395](https://github.com/beatzball/caribou/pull/395) [`171bb3f`](https://github.com/beatzball/caribou/commit/171bb3f64a0fa819d65da732da7738f38b87c908) Thanks [@beatzball](https://github.com/beatzball)! - Pages and scripts arrive in fewer bytes: the server sends its HTML in larger pieces, which compress better, and scripts are compressed at build. The server also stops rendering a page when the reader leaves.

- [#401](https://github.com/beatzball/caribou/pull/401) [`33efdad`](https://github.com/beatzball/caribou/commit/33efdadae9e597bc9afc45de0de2324c31110774) Thanks [@beatzball](https://github.com/beatzball)! - A long name or handle no longer makes the page scroll sideways on a phone.

- [#405](https://github.com/beatzball/caribou/pull/405) [`c355e34`](https://github.com/beatzball/caribou/commit/c355e34fecb7822fb42afe456f7d95ea57861209) Thanks [@beatzball](https://github.com/beatzball)! - Pages are ready sooner on a first visit: the HTML now names all the scripts of its page, so the browser asks for them at once and not step by step.

- [#406](https://github.com/beatzball/caribou/pull/406) [`aaa5c39`](https://github.com/beatzball/caribou/commit/aaa5c39e62bce8439eb97c6ba686100073179479) Thanks [@beatzball](https://github.com/beatzball)! - Links to Mastodon posts now open for visitors who are not signed in, and for people on another server. The link names the author's server and the post's id there, and Caribou reads the post from that server. A post by another author is never shown in its place. When Caribou cannot read the post, the page links to the author's server. The check of an address is stricter, and posts from another server stay out of the reader's cache.

- [#389](https://github.com/beatzball/caribou/pull/389) [`7d317db`](https://github.com/beatzball/caribou/commit/7d317db8f5c8805aa9012ee1000903da1f9989bd) Thanks [@beatzball](https://github.com/beatzball)! - A thread shows the post as soon as it is ready. When the post or its replies cannot load, the page says so and has a Retry button, and a later visit loads the thread again.

- [#403](https://github.com/beatzball/caribou/pull/403) [`a262da3`](https://github.com/beatzball/caribou/commit/a262da32c3a10478c9e0880d75f4dac4f0f12751) Thanks [@beatzball](https://github.com/beatzball)! - Followers-only and direct posts open as a thread when your Mastodon account can read them, and a thread shows the private replies you may see. When a page has the post but not its replies, it says so and has a Retry button.

- Updated dependencies [[`b0386a1`](https://github.com/beatzball/caribou/commit/b0386a1362a10a352a2301a40b621c7b6ccda8b6), [`3f1dbb5`](https://github.com/beatzball/caribou/commit/3f1dbb56fb53895c7ba633566dd3b2d82fc462ec), [`aaa5c39`](https://github.com/beatzball/caribou/commit/aaa5c39e62bce8439eb97c6ba686100073179479), [`3f1dbb5`](https://github.com/beatzball/caribou/commit/3f1dbb56fb53895c7ba633566dd3b2d82fc462ec), [`7d317db`](https://github.com/beatzball/caribou/commit/7d317db8f5c8805aa9012ee1000903da1f9989bd), [`a262da3`](https://github.com/beatzball/caribou/commit/a262da32c3a10478c9e0880d75f4dac4f0f12751)]:
  - @beatzball/caribou-bluesky-client@0.2.2
  - @beatzball/caribou-mastodon-client@0.5.1
  - @beatzball/caribou-state@0.5.2

## 0.17.2

### Patch Changes

- [#381](https://github.com/beatzball/caribou/pull/381) [`2b67073`](https://github.com/beatzball/caribou/commit/2b670738a90cdb9ae6ed7e5fa822f771057dd28f) Thanks [@beatzball](https://github.com/beatzball)! - Page data in the server's HTML escapes every `<`, so any text in a post or a name stays text while the page loads.

- [#380](https://github.com/beatzball/caribou/pull/380) [`cec3872`](https://github.com/beatzball/caribou/commit/cec38729547f004a9bdfb3dcc9b81e3a3993fe17) Thanks [@beatzball](https://github.com/beatzball)! - Requests from the server to other servers now have time and size limits, and go only to public servers. A slow server no longer holds a page for minutes: the page shows its error message after a few seconds.

## 0.17.1

### Patch Changes

- [#346](https://github.com/beatzball/caribou/pull/346) [`fce492d`](https://github.com/beatzball/caribou/commit/fce492d2469c0cff5bd0d1d0e0844f06d9cb18a0) Thanks [@beatzball](https://github.com/beatzball)! - Settings > Appearance: the accent color swatches have a gap between them, up to 12px, so the colors and their names no longer run together. Six still fit one row on a 320px phone.

## 0.17.0

### Minor Changes

- [#336](https://github.com/beatzball/caribou/pull/336) [`723082b`](https://github.com/beatzball/caribou/commit/723082b9d8bb1a2408c720ea87871c0b89af7066) Thanks [@beatzball](https://github.com/beatzball)! - The Text size control in Settings → Appearance is now one row of five steps, smallest on the left. Each step shows "Aa" at the size it gives the page, and the name of the checked step shows under the row. The steps are still radios: the arrow keys move the choice, and a screen reader says the step's name (for example "Larger"). The steps are farther apart, and Default is a little larger: at a 16px browser size they are 13, 15, 17, 21 and 25px (before: 14, 15, 16, 18 and 20px). A reader who chose a step keeps it. So that the largest step still fits, the desktop nav rail gets wider with the text, a post's action buttons and a profile's counts wrap to a second row when they run out of room, and the phone's bottom bar icons stop growing at 26px, so the bar keeps its height. On phones up to 480px wide a post's action buttons have a little less side padding, so a busy Bluesky post's buttons still fit one row at 360px with the larger default. On a wide window the account menu opens above its button at every text size, and the tablet rail's icons stop growing at 22px. In Settings, "Sign out of" and "Switch to" rows break inside a long handle instead of running off a small phone.

### Patch Changes

- Updated dependencies [[`723082b`](https://github.com/beatzball/caribou/commit/723082b9d8bb1a2408c720ea87871c0b89af7066)]:
  - @beatzball/caribou-design-tokens@0.4.0

## 0.16.0

### Minor Changes

- [#338](https://github.com/beatzball/caribou/pull/338) [`624b65c`](https://github.com/beatzball/caribou/commit/624b65c84bd099a4cd1555eac3010c7ac78bfbde) Thanks [@beatzball](https://github.com/beatzball)! - Add an accent color choice to Settings > Appearance: Blue (the default), Purple, Pink, Red, Orange or Green. It changes links, buttons, the selected tab and the focus ring, in both themes. It is saved for this device and applied before the first paint, also on the loading screen and the sign-in pages.

### Patch Changes

- Updated dependencies [[`624b65c`](https://github.com/beatzball/caribou/commit/624b65c84bd099a4cd1555eac3010c7ac78bfbde)]:
  - @beatzball/caribou-design-tokens@0.3.0

## 0.15.0

### Minor Changes

- [#335](https://github.com/beatzball/caribou/pull/335) [`679d3bf`](https://github.com/beatzball/caribou/commit/679d3bf799550b924bc19a51b4c5f8e776882988) Thanks [@beatzball](https://github.com/beatzball)! - The Home item in the nav now shows which network the active account is on: the Mastodon icon for a Mastodon account, the Bluesky icon for a Bluesky account, and the house when no one is signed in. It is right from the first paint and changes as soon as you switch account.

## 0.14.1

### Patch Changes

- [#332](https://github.com/beatzball/caribou/pull/332) [`c7db580`](https://github.com/beatzball/caribou/commit/c7db5809b07fc53b5d756be3d5fc1aaee7922348) Thanks [@beatzball](https://github.com/beatzball)! - A click on a link right after a page loads no longer does nothing. When the app took over the page between the press and the release of the mouse button, the browser did not count it as a click. The app now waits for the release before it takes over, for at most a second.

  The app also marks a page as leaving when the browser hides it, not only when the leave starts. This is a safety step for the guard that stops a reload while a page is leaving.

## 0.14.0

### Minor Changes

- [#311](https://github.com/beatzball/caribou/pull/311) [`f1c7417`](https://github.com/beatzball/caribou/commit/f1c7417b4558483f46b91c6fd21f6e712153f107) Thanks [@beatzball](https://github.com/beatzball)! - Settings → Appearance has a Text size control with five steps: Smallest, Smaller, Default, Larger and Largest. Default is the size the app had before. One choice changes posts, names, menus, buttons and the compose box together. It is kept on this device, for every account and when no one is signed in, and it applies before the first paint, so a page never shows the wrong size first. The change shows at once, in other open tabs too, and a sample post under the choices shows post text at that size. The size is a percentage of the browser's own text size, so browser zoom and the system text size still work. At the largest step on a 320px-wide phone, the checked pages (home, a thread, a profile, notifications, search, settings, both sign-in forms and Muted words) do not scroll sideways: a profile's Follow button now moves under the name when the name would have too little room. The Mastodon server and Bluesky handle fields on the sign-in page now use the page font, as every other field does, so they follow the text size too. Text fields never go under 16px, so at the two smaller steps iOS Safari does not zoom the page when a field gets focus.

### Patch Changes

- Updated dependencies [[`f1c7417`](https://github.com/beatzball/caribou/commit/f1c7417b4558483f46b91c6fd21f6e712153f107)]:
  - @beatzball/caribou-design-tokens@0.2.0

## 0.13.0

### Minor Changes

- [#314](https://github.com/beatzball/caribou/pull/314) [`2fb11a5`](https://github.com/beatzball/caribou/commit/2fb11a5722c37835d2f30cb5e0079df37c4d012a) Thanks [@beatzball](https://github.com/beatzball)! - Swipe the media viewer away. At normal size, drag the image up or down with a finger or the mouse: the image follows, and the dark backdrop fades as it goes. Let go far enough, or with a quick flick, and the viewer closes and focus goes back to the thumbnail; a short drag springs the image back. Zoomed in, a drag still pans, and a second finger turns a swipe into a pinch. With reduced motion the image does not spring or fly out: the viewer just closes or snaps back. A long image description now scrolls on its own, and is a tab stop when it does. If the reader turns reduced transparency on or off while the viewer is open, the browser's bars follow the new dim. On a Mac, Safari's toolbar also takes the viewer's dim while it is open.

## 0.12.12

### Patch Changes

- [#315](https://github.com/beatzball/caribou/pull/315) [`d545778`](https://github.com/beatzball/caribou/commit/d545778d4333c04af2ebaf22720fd941b78470e2) Thanks [@beatzball](https://github.com/beatzball)! - Leaving a page while its code is still loading no longer sends you back to it. In Safari and Firefox, a typed address, a bookmark or a link to another site opened right after a page loaded could land on the page you left. The app read the code the browser dropped as a sign of a new deploy and loaded the old page again, which cancelled your navigation. Now it does not reload while the page is leaving.

## 0.12.11

### Patch Changes

- [#312](https://github.com/beatzball/caribou/pull/312) [`957a4cb`](https://github.com/beatzball/caribou/commit/957a4cb0b2d14f0fea944846f7065cd665aa614e) Thanks [@beatzball](https://github.com/beatzball)! - On a phone, the media viewer's dim now reaches the top and bottom of the screen. While the viewer is open, the browser's own bars take the same dim: Safari 26 on iOS from a thin strip at each edge of the page, older Safari and Chrome from the theme color. Closing the viewer gives the bars the page color back, also after a theme change while it was open. Close, the key hint and the description stay clear of the notch and the home indicator, in portrait and landscape.

## 0.12.10

### Patch Changes

- [#307](https://github.com/beatzball/caribou/pull/307) [`020ae4b`](https://github.com/beatzball/caribou/commit/020ae4b98590832085f4b79f0cb6b2829e8bf95f) Thanks [@beatzball](https://github.com/beatzball)! - The media viewer no longer draws a solid box. The image floats over a dark, blurred view of the page, in the light and the dark theme. The key hint, the description and Close each sit on a small dark surface, so they read over any page, and Close has a white-on-black focus ring. With reduced transparency the backdrop is an 85% black tint, the surfaces are solid black, and nothing blurs; where blur is not supported the tint is darker. A click on any empty place around the image now closes the viewer at 1x; a click on the image, the text or a control does not, and neither does a drag, a pinch or any click while zoomed. A double click on an empty place keeps the viewer open (beside the image it zooms), and its second click never reaches the page behind. Opening the viewer again right after Escape no longer shows it empty.

## 0.12.9

### Patch Changes

- [#304](https://github.com/beatzball/caribou/pull/304) [`fc1d47d`](https://github.com/beatzball/caribou/commit/fc1d47dc01620adabf661d0f36d8b6ba3f0aaa7b) Thanks [@beatzball](https://github.com/beatzball)! - Zoom the image in the media viewer, not the page. The viewer now fills most of the screen. Pinch, double-tap, ctrl+wheel or a trackpad pinch zoom and pan only the image, and a zoomed image uses the whole viewer. The `+`, `-` and `0` keys zoom, and the arrow keys move a zoomed image; the dialog names these keys. The Close bar stays in place, and closing resets the zoom. Page zoom stays on everywhere else.

## 0.12.8

### Patch Changes

- [#296](https://github.com/beatzball/caribou/pull/296) [`9f59562`](https://github.com/beatzball/caribou/commit/9f595628ac69b141634ffd787ba67079e4eac2d3) Thanks [@beatzball](https://github.com/beatzball)! - Give routes descriptive titles across full loads and client navigation, preserving thread author titles before lazy elements upgrade. Expose profile and reading-page headings, keep one h1 in sign-in placeholders, and group supporting desktop rail content in a named landmark.

## 0.12.7

### Patch Changes

- [#297](https://github.com/beatzball/caribou/pull/297) [`504db80`](https://github.com/beatzball/caribou/commit/504db8034b1ce3bd5e44af512987fe92e0c9b8d1) Thanks [@beatzball](https://github.com/beatzball)! - Keep keyboard focus clear of phone navigation and make Skip to content reach main. Restore focus after applying new posts, removing compose attachments, and dismissing toasts.

## 0.12.6

### Patch Changes

- [#293](https://github.com/beatzball/caribou/pull/293) [`160f02b`](https://github.com/beatzball/caribou/commit/160f02b29c41a4a5253eea1511786ac139c6a153) Thanks [@beatzball](https://github.com/beatzball)! - Keep phone post actions and anchored menus inside the viewport. Enlarge blog article links, attachment ALT badges, and compose media-label targets.

## 0.12.5

### Patch Changes

- [#294](https://github.com/beatzball/caribou/pull/294) [`e54136a`](https://github.com/beatzball/caribou/commit/e54136afd2acb041d37630a09354f96a7e9003d3) Thanks [@beatzball](https://github.com/beatzball)! - Announce new-post availability and notification filter loading and empty results through persistent polite status regions while preserving reader focus.

## 0.12.4

### Patch Changes

- [#295](https://github.com/beatzball/caribou/pull/295) [`5075d96`](https://github.com/beatzball/caribou/commit/5075d9667c9d53dd03ce6acd0c1f8b75bce2e3c9) Thanks [@beatzball](https://github.com/beatzball)! - Improve placeholder and unfocused field contrast. Keep thread ancestors opaque and show contrasting keyboard focus over media. Paint image and GIF focus strokes above their media content.

- Updated dependencies [[`5075d96`](https://github.com/beatzball/caribou/commit/5075d9667c9d53dd03ce6acd0c1f8b75bce2e3c9)]:
  - @beatzball/caribou-design-tokens@0.1.3

## 0.12.3

### Patch Changes

- [#285](https://github.com/beatzball/caribou/pull/285) [`1dff252`](https://github.com/beatzball/caribou/commit/1dff252fcd08a26fbdbb2655de37868469b8e2db) Thanks [@beatzball](https://github.com/beatzball)! - Show the latest local Bluesky session-end reason in Settings → Accounts as selectable plain text, without tokens or personal data.

- Updated dependencies [[`1dff252`](https://github.com/beatzball/caribou/commit/1dff252fcd08a26fbdbb2655de37868469b8e2db), [`1dff252`](https://github.com/beatzball/caribou/commit/1dff252fcd08a26fbdbb2655de37868469b8e2db)]:
  - @beatzball/caribou-state@0.5.1
  - @beatzball/caribou-bluesky-client@0.2.1

## 0.12.2

### Patch Changes

- [#283](https://github.com/beatzball/caribou/pull/283) [`668d6f8`](https://github.com/beatzball/caribou/commit/668d6f8bb5d1ed6e3629f09b375a7f04d492c5e2) Thanks [@beatzball](https://github.com/beatzball)! - Keep compose above the iOS keyboard with a sheet sized to the visual viewport, and lock the page until compose closes. Preserve sticky navigation and Back/Forward reading positions while composing. Show send and upload errors inside the composer and restore focus to its invoking control after touch activation. Bound long error alerts on phones so the editor and posting controls stay above the keyboard.

## 0.12.1

### Patch Changes

- [#281](https://github.com/beatzball/caribou/pull/281) [`a30c4ba`](https://github.com/beatzball/caribou/commit/a30c4ba8e72c86bdadbad7ed4f7d57ad48761170) Thanks [@beatzball](https://github.com/beatzball)! - Start native Bluesky video playback inside the play press when supported. Load hls.js only without native support or once after a native playback error, keeping native remote playback available.

- [#278](https://github.com/beatzball/caribou/pull/278) [`a49c476`](https://github.com/beatzball/caribou/commit/a49c476b6da423431d34bb00a00c74a2ae591e01) Thanks [@beatzball](https://github.com/beatzball)! - Prefer hls.js for Bluesky videos when Media Source Extensions are available, fixing playback in Vivaldi on macOS. Keep native HLS as a fallback and retry hls.js once after a native playback error.

## 0.12.0

### Minor Changes

- [#276](https://github.com/beatzball/caribou/pull/276) [`580ad61`](https://github.com/beatzball/caribou/commit/580ad61165958e6e6b2badf52d59a60d4ba930fe) Thanks [@beatzball](https://github.com/beatzball)! - Bluesky Home shows threads as bsky.app does. A reply is drawn with its parent above it, and the root when it differs, joined by a thread line. A "…" marker shows when posts are skipped. Each post keeps its own card, moderation and time link. Each thread shows once, at its newest entry, across pages. Reposts stay on their own. Mastodon is unchanged.

### Patch Changes

- [#266](https://github.com/beatzball/caribou/pull/266) [`4c10394`](https://github.com/beatzball/caribou/commit/4c103947ece5f8c91338fd167d8ac61e21b22d2c) Thanks [@beatzball](https://github.com/beatzball)! - Delete and redraft keep reply and quote limits in step. A redraft opens with the limits the post had. When the limits cannot be read, the toast says so and the post is not deleted. A reply with limits says "Its reply and quote limits are not kept."

- [#265](https://github.com/beatzball/caribou/pull/265) [`a64b5c0`](https://github.com/beatzball/caribou/commit/a64b5c05f4ccd895ef355e3e62d3f5c4d421cfaf) Thanks [@beatzball](https://github.com/beatzball)! - A Bluesky removal or muted-words edit answered while its account was away now reloads that account after any reload already running, so the last load reads the prefs after the write.

- [#264](https://github.com/beatzball/caribou/pull/264) [`06d2a84`](https://github.com/beatzball/caribou/commit/06d2a84a5dd009b1bde832aae35e8630c5b0615f) Thanks [@beatzball](https://github.com/beatzball)! - The hashtag page keeps the Bluesky body after a switch to a Mastodon account, when the page was loaded in full by a Bluesky reader. Before, the address said `?net=bsky` but the page showed the Mastodon body.

- [#272](https://github.com/beatzball/caribou/pull/272) [`8726ea4`](https://github.com/beatzball/caribou/commit/8726ea42894f38457ecc1f7c7133493241bb9b4a) Thanks [@beatzball](https://github.com/beatzball)! - Bluesky: a signed-in post page opened by a handle address (`/@<handle>/<rkey>`, as a card's time link makes) now loads. The thread reads the post by its DID address, because the AppView answers `getPosts` with an error for a handle address (#271).

- [#274](https://github.com/beatzball/caribou/pull/274) [`6795621`](https://github.com/beatzball/caribou/commit/6795621cfeef165bb4b541ca5ad692c053df9b13) Thanks [@beatzball](https://github.com/beatzball)! - Bluesky: a signed-in post page now shows its posts. Before, every card in the thread stayed on "Checking this post against your moderation settings…". The page kept the server's signed-out copy of the thread and gave it to the signed-in reader. A kept thread now belongs to one reader (#273).

- Updated dependencies [[`4c10394`](https://github.com/beatzball/caribou/commit/4c103947ece5f8c91338fd167d8ac61e21b22d2c), [`a64b5c0`](https://github.com/beatzball/caribou/commit/a64b5c05f4ccd895ef355e3e62d3f5c4d421cfaf), [`580ad61`](https://github.com/beatzball/caribou/commit/580ad61165958e6e6b2badf52d59a60d4ba930fe), [`580ad61`](https://github.com/beatzball/caribou/commit/580ad61165958e6e6b2badf52d59a60d4ba930fe), [`580ad61`](https://github.com/beatzball/caribou/commit/580ad61165958e6e6b2badf52d59a60d4ba930fe), [`4c10394`](https://github.com/beatzball/caribou/commit/4c103947ece5f8c91338fd167d8ac61e21b22d2c)]:
  - @beatzball/caribou-bluesky-client@0.2.0
  - @beatzball/caribou-mastodon-client@0.5.0
  - @beatzball/caribou-state@0.5.0

## 0.11.2

### Patch Changes

- [#257](https://github.com/beatzball/caribou/pull/257) [`049c6c3`](https://github.com/beatzball/caribou/commit/049c6c355c1edd3c618454b769971b6377b23265) Thanks [@beatzball](https://github.com/beatzball)! - A Bluesky post's More menu has "Act as another account…" when another Bluesky account is signed in. The dialog lists only Bluesky accounts. It shows that account's own Favourite, Boost and Bookmark and writes as that account. The card keeps the active account's view. An expired account says it is signed out and writes nothing. Mastodon posts show no picker yet (#131).

- [#258](https://github.com/beatzball/caribou/pull/258) [`03e5c8d`](https://github.com/beatzball/caribou/commit/03e5c8dbd8b2943bc1e86d3c2e0fb72ea01bc6ae) Thanks [@beatzball](https://github.com/beatzball)! - Bluesky compose: a new post or a quote can limit who replies (everyone, nobody, people you mention, people you follow, your followers, one of your lists) and turn quotes off. The composer says the limit in plain words. A reply has no such control.

- [#259](https://github.com/beatzball/caribou/pull/259) [`9cc3cf2`](https://github.com/beatzball/caribou/commit/9cc3cf27e605dbec45895375ea07db7af192b780) Thanks [@beatzball](https://github.com/beatzball)! - Bluesky compose shows a link card for the first link in the text, with a Remove button. The card is fetched once after typing pauses, and Post sends it as an external embed with its image.

- [#260](https://github.com/beatzball/caribou/pull/260) [`cf311f6`](https://github.com/beatzball/caribou/commit/cf311f6822e5ad00a5cb2151059f37e6daf696e4) Thanks [@beatzball](https://github.com/beatzball)! - Bluesky muted words on the filters screen. With a Bluesky account, /settings/moderation lists the muted words and adds or removes them: the word, text and tags or tags only, how long, and everyone or only people you do not follow. An expired word stays in the list. After a save, the words apply with no page reload. The Mastodon filters screen is as before.

- [#256](https://github.com/beatzball/caribou/pull/256) [`0b8d690`](https://github.com/beatzball/caribou/commit/0b8d690c6ace2f4cd290937f66962ffc417723f2) Thanks [@beatzball](https://github.com/beatzball)! - Play Bluesky videos in the post card. The thumbnail stays until you press play. Safari plays the stream natively; other browsers load hls.js on the first press only. A stream that fails says so and links to bsky.app.

- Updated dependencies [[`049c6c3`](https://github.com/beatzball/caribou/commit/049c6c355c1edd3c618454b769971b6377b23265), [`03e5c8d`](https://github.com/beatzball/caribou/commit/03e5c8dbd8b2943bc1e86d3c2e0fb72ea01bc6ae), [`03e5c8d`](https://github.com/beatzball/caribou/commit/03e5c8dbd8b2943bc1e86d3c2e0fb72ea01bc6ae), [`03e5c8d`](https://github.com/beatzball/caribou/commit/03e5c8dbd8b2943bc1e86d3c2e0fb72ea01bc6ae), [`9cc3cf2`](https://github.com/beatzball/caribou/commit/9cc3cf27e605dbec45895375ea07db7af192b780), [`9cc3cf2`](https://github.com/beatzball/caribou/commit/9cc3cf27e605dbec45895375ea07db7af192b780), [`cf311f6`](https://github.com/beatzball/caribou/commit/cf311f6822e5ad00a5cb2151059f37e6daf696e4), [`cf311f6`](https://github.com/beatzball/caribou/commit/cf311f6822e5ad00a5cb2151059f37e6daf696e4), [`0b8d690`](https://github.com/beatzball/caribou/commit/0b8d690c6ace2f4cd290937f66962ffc417723f2)]:
  - @beatzball/caribou-state@0.4.11
  - @beatzball/caribou-bluesky-client@0.1.6
  - @beatzball/caribou-mastodon-client@0.4.9

## 0.11.1

### Patch Changes

- [#249](https://github.com/beatzball/caribou/pull/249) [`56cb752`](https://github.com/beatzball/caribou/commit/56cb7521f8830515a9a19be4c65421d9de0839c0) Thanks [@beatzball](https://github.com/beatzball)! - Bluesky: pinned feeds on Home. With a Bluesky account active, Home shows tabs: Following first, then your pinned feeds. Each tab is its own address, so Back keeps your place in it. A new Feeds item lists your saved feeds and opens one as a Home tab. A feed that is gone or does not load says so in its tab. Caribou only reads your feeds; it does not change them. Mastodon Home does not change. A feed's posts hide when you mute or block their author, as on Following. Retry on the Feeds page keeps focus.

- [#247](https://github.com/beatzball/caribou/pull/247) [`58fddb9`](https://github.com/beatzball/caribou/commit/58fddb9033aee1dd0abc589537ac6299e28b4bbc) Thanks [@beatzball](https://github.com/beatzball)! - Bluesky follow-ups. Back from the authorization server (page cache) no longer leaves the sign-in form stuck on "Connecting…". A later focus in a sign-in field no longer moves focus back into it on the next visit. After Unblock, the profile header shows Follow again when the AppView catches up. A redraft whose rename storage refused now gets the kept-redraft words in the composer.

- [#248](https://github.com/beatzball/caribou/pull/248) [`c2d60d5`](https://github.com/beatzball/caribou/commit/c2d60d5bb6e08865d1f356639fee2474f19f01f1) Thanks [@beatzball](https://github.com/beatzball)! - Bluesky: when a labeler in your moderation settings is gone, a notice names it and offers to remove it, after you confirm. Until then, Bluesky posts stay covered.

- [#250](https://github.com/beatzball/caribou/pull/250) [`1f1c35e`](https://github.com/beatzball/caribou/commit/1f1c35e77bf35662942f880c6f7a9f7ed40f6abf) Thanks [@beatzball](https://github.com/beatzball)! - Lists work for a Bluesky account. The nav rail shows Lists. The New list and Edit list dialogs ask for the title only and say that Bluesky lists are public. A title over 64 bytes is refused. The list picker does not ask for a follow. Member rows go through moderation, and a member with no decision is covered. A Bluesky member links to its handle or DID. Mastodon lists do not change. Member rows follow the reader veil. The Bluesky delete confirm does not say the accounts stay followed, and the signed-out list placeholders name no network. An open Members panel loads again when its cache is dropped. An open list picker loads its boxes again when their cache is dropped.

- [#251](https://github.com/beatzball/caribou/pull/251) [`f9e07a4`](https://github.com/beatzball/caribou/commit/f9e07a4f90492b1240fe32478bea7f60a197a6ef) Thanks [@beatzball](https://github.com/beatzball)! - Bluesky search and hashtag page. With a Bluesky account active, Search is in the nav. It finds people and posts, with "More people" and "More posts" buttons, and plain messages for no results, errors and rate limits. Each person row follows the reader's moderation settings. `/tags/<tag>?net=bsky` shows the tag's newest posts to a reader with a Bluesky account active; anyone else sees a sign-in note and a link to the tag on bsky.app. A tag in a Bluesky post opens this page in the app. The hashtag page hides Follow when the account's network cannot follow tags.

- Updated dependencies [[`56cb752`](https://github.com/beatzball/caribou/commit/56cb7521f8830515a9a19be4c65421d9de0839c0), [`56cb752`](https://github.com/beatzball/caribou/commit/56cb7521f8830515a9a19be4c65421d9de0839c0), [`56cb752`](https://github.com/beatzball/caribou/commit/56cb7521f8830515a9a19be4c65421d9de0839c0), [`58fddb9`](https://github.com/beatzball/caribou/commit/58fddb9033aee1dd0abc589537ac6299e28b4bbc), [`c2d60d5`](https://github.com/beatzball/caribou/commit/c2d60d5bb6e08865d1f356639fee2474f19f01f1), [`1f1c35e`](https://github.com/beatzball/caribou/commit/1f1c35e77bf35662942f880c6f7a9f7ed40f6abf), [`1f1c35e`](https://github.com/beatzball/caribou/commit/1f1c35e77bf35662942f880c6f7a9f7ed40f6abf), [`f9e07a4`](https://github.com/beatzball/caribou/commit/f9e07a4f90492b1240fe32478bea7f60a197a6ef), [`f9e07a4`](https://github.com/beatzball/caribou/commit/f9e07a4f90492b1240fe32478bea7f60a197a6ef)]:
  - @beatzball/caribou-bluesky-client@0.1.5
  - @beatzball/caribou-state@0.4.10
  - @beatzball/caribou-mastodon-client@0.4.8

## 0.11.0

### Minor Changes

- [#244](https://github.com/beatzball/caribou/pull/244) [`4f7a387`](https://github.com/beatzball/caribou/commit/4f7a3876bc12bf489b1eba26e6b342fc9744c582) Thanks [@beatzball](https://github.com/beatzball)! - Bluesky is on for everyone. The landing page shows the Mastodon and Bluesky sign-in panels to every visitor, with no browser flag. The server renders Bluesky profiles and posts by default. Set `BLUESKY_SSR` to `0`, `false`, `off` or `no` to turn that off; the server logs which it is at start. A tab chosen or a handle typed while the page loads is kept.

### Patch Changes

- Updated dependencies [[`4f7a387`](https://github.com/beatzball/caribou/commit/4f7a3876bc12bf489b1eba26e6b342fc9744c582)]:
  - @beatzball/caribou-bluesky-client@0.1.4

## 0.10.11

### Patch Changes

- [#236](https://github.com/beatzball/caribou/pull/236) [`ee3d0e4`](https://github.com/beatzball/caribou/commit/ee3d0e4055687c132cb0db1426f1cb3ba8ba885f) Thanks [@beatzball](https://github.com/beatzball)! - Bluesky card actions. Reply and Quote are off, with a reason, when the author limited replies or quotes. A new Quote button (Bluesky posts only) opens the composer. The Bluesky block confirm says blocks are public. On a small phone a Bluesky bar has less padding and short counts (2.1K). A busy post fits on one row from 360 px; at 320 px the bar can wrap, and the page never scrolls sideways. Follow waits until the follow state is known. A known block still shows Unblock. Add an e2e spec for the Mastodon boost paths.

- [#232](https://github.com/beatzball/caribou/pull/232) [`1b953ac`](https://github.com/beatzball/caribou/commit/1b953acbdcbf6a354230144d2aa9527d5bcc60e0) Thanks [@beatzball](https://github.com/beatzball)! - Bluesky compose: a 300-grapheme and 3000-byte counter, images resized in the browser to 2 MB, alt text in the embed, a label menu, reply and quote with strong refs, and a retry that checks the PDS so a post is never sent twice. Behind the Bluesky flag.

- [#235](https://github.com/beatzball/caribou/pull/235) [`c8344a4`](https://github.com/beatzball/caribou/commit/c8344a4a5939ee33876feff78cd636ff5c0333f1) Thanks [@beatzball](https://github.com/beatzball)! - The Bluesky e2e fixture server no longer exposes `atproto-content-labelers` unless a test asks, as on the real servers. A new e2e test checks that a clean post in Following shows with no moderation cover.

  The active Bluesky reader's label definitions are checked again every 10 minutes while the page is visible, and when the app comes back to the foreground.

- [#231](https://github.com/beatzball/caribou/pull/231) [`847d947`](https://github.com/beatzball/caribou/commit/847d947229bc06343cccb3a712c54db848b2aba1) Thanks [@beatzball](https://github.com/beatzball)! - Bluesky notifications (behind the Bluesky flag). The list groups likes, reposts and follows, says "liked" and "reposted", and links each account by its handle. It sends `updateSeen` when the full list is on screen, once per new notification. A list whose first page is empty but has a cursor shows "Load older" instead of "No notifications yet". Each Bluesky author gets the reader's moderation decision (filter, cover, avatar blur). When a "Load older" click ends the list, focus moves to the end notice. An author's decision counts only once it is settled for the reader; until then the author is covered. Focus moves to the end notice only if the reader has not moved it. Notices go by the rows left after filters.

- [#237](https://github.com/beatzball/caribou/pull/237) [`1ce053d`](https://github.com/beatzball/caribou/commit/1ce053d1d3d9bf7deb1e279e5319dacfc64838fc) Thanks [@beatzball](https://github.com/beatzball)! - Bluesky: Delete and "Delete & redraft" on your own post. Redraft reads the post, asks, then re-encodes and uploads the images and stores the draft (with the image bytes) before it deletes the post, so nothing can be lost after the delete. The new post gets a new record key. A post with nothing that can be kept is not deleted. A post already deleted leaves the list. A second redraft of a post opens the stored one instead. Post waits while a reply or quote target is checked. The label menu adds Suggestive. Mastodon delete and redraft do not change.

- [#241](https://github.com/beatzball/caribou/pull/241) [`110d0fa`](https://github.com/beatzball/caribou/commit/110d0fa17b52bc976344d7aef1d8412797b2771c) Thanks [@beatzball](https://github.com/beatzball)! - A remote profile whose server refuses Caribou's server (a 401 or a 403) no longer shows "Couldn't load profile". Signed in with a Mastodon account, the profile and its posts load through your own server, which resolves the account by search when it has not seen it yet. If your server fails to answer, the page says it couldn't load the account and offers a Retry. The posts link to and act on your own server. Signed out, the page says that server does not allow it and links to the account's own page. The server waits 60 seconds before it asks a refusing server again.

- Updated dependencies [[`ee3d0e4`](https://github.com/beatzball/caribou/commit/ee3d0e4055687c132cb0db1426f1cb3ba8ba885f), [`ee3d0e4`](https://github.com/beatzball/caribou/commit/ee3d0e4055687c132cb0db1426f1cb3ba8ba885f), [`ee3d0e4`](https://github.com/beatzball/caribou/commit/ee3d0e4055687c132cb0db1426f1cb3ba8ba885f), [`1b953ac`](https://github.com/beatzball/caribou/commit/1b953acbdcbf6a354230144d2aa9527d5bcc60e0), [`1b953ac`](https://github.com/beatzball/caribou/commit/1b953acbdcbf6a354230144d2aa9527d5bcc60e0), [`1b953ac`](https://github.com/beatzball/caribou/commit/1b953acbdcbf6a354230144d2aa9527d5bcc60e0), [`c8344a4`](https://github.com/beatzball/caribou/commit/c8344a4a5939ee33876feff78cd636ff5c0333f1), [`847d947`](https://github.com/beatzball/caribou/commit/847d947229bc06343cccb3a712c54db848b2aba1), [`847d947`](https://github.com/beatzball/caribou/commit/847d947229bc06343cccb3a712c54db848b2aba1), [`847d947`](https://github.com/beatzball/caribou/commit/847d947229bc06343cccb3a712c54db848b2aba1), [`1ce053d`](https://github.com/beatzball/caribou/commit/1ce053d1d3d9bf7deb1e279e5319dacfc64838fc), [`1ce053d`](https://github.com/beatzball/caribou/commit/1ce053d1d3d9bf7deb1e279e5319dacfc64838fc), [`1ce053d`](https://github.com/beatzball/caribou/commit/1ce053d1d3d9bf7deb1e279e5319dacfc64838fc)]:
  - @beatzball/caribou-bluesky-client@0.1.3
  - @beatzball/caribou-state@0.4.9
  - @beatzball/caribou-mastodon-client@0.4.7

## 0.10.10

### Patch Changes

- [#230](https://github.com/beatzball/caribou/pull/230) [`e70b6d7`](https://github.com/beatzball/caribou/commit/e70b6d7c2b3f2d40edf62820cb8ee15bba75847d) Thanks [@beatzball](https://github.com/beatzball)! - Bluesky SSR has a named 30 s TTL for each page call (profile, author feed, thread); errors and 429s are never cached. When the public AppView answers 429, the page is a loading shell with no account data, the server makes no Bluesky fetch until `Retry-After` has passed (at most 60 s, 30 s when missing), and the browser reads the page from the AppView itself through the same signed-out guard as the server, or as the active Bluesky account. A 429 on any call, label definitions included, defers the page. A browser read that answers after the reader left is dropped, and the page cache never keeps a deferred page. A Mastodon post link that leaves Caribou now says in its name that it opens the post on its own server in a new tab.

- [#228](https://github.com/beatzball/caribou/pull/228) [`a9931de`](https://github.com/beatzball/caribou/commit/a9931deafacaa9aa23e75b0e362abcc1bb0be52b) Thanks [@beatzball](https://github.com/beatzball)! - The server paints Bluesky profiles and threads signed out, from the public AppView (`BLUESKY_PUBLIC_APPVIEW`, no redirects followed), when `BLUESKY_SSR=1` is set; without it nothing changes, and the SDK is not loaded. With it, every reader gets these pages for Bluesky routes. Route rules follow spec 8.4: `@name@host` is Mastodon, `@did:…` and a dotted `@name` are Bluesky; the server decodes the segment as the client does. A bad handle, DID or record key gets a 404 page and no request. The server runs moderation with the signed-out defaults. An author shows signed out only when its labels were read and none is `!no-unauthenticated`: a missing or partial author, or labels that are null or not an array, is hidden, at every place (profile, feed item, reposter, quote, reply parent and root, thread post, record card creator). Their name, handle, avatar, banner, bio and text are not in the response at all; the page shows "This account asked to be seen only by signed-in readers." A page opened by DID shows the handle in the address bar after hydration. Mastodon profile and post links never use a bare dotted `/@name`: they take a known host, then the account URL's host; with neither, a profile links to a search, and a post links to its own page or is not a link. The reader check no longer sends Bluesky posts to a Mastodon server.

- Updated dependencies [[`e70b6d7`](https://github.com/beatzball/caribou/commit/e70b6d7c2b3f2d40edf62820cb8ee15bba75847d), [`a9931de`](https://github.com/beatzball/caribou/commit/a9931deafacaa9aa23e75b0e362abcc1bb0be52b)]:
  - @beatzball/caribou-bluesky-client@0.1.2

## 0.10.9

### Patch Changes

- [#224](https://github.com/beatzball/caribou/pull/224) [`5165742`](https://github.com/beatzball/caribou/commit/5165742dbd2fe695d17192eb3e834113377e8d7b) Thanks [@beatzball](https://github.com/beatzball)! - Serve the atproto OAuth client metadata at `/oauth/client-metadata.json`, built from `PUBLIC_BASE_URL`, and a handle resolver at `/xrpc/com.atproto.identity.resolveHandle`. The resolver looks up DNS and HTTPS behind an SSRF guard bound to the connection: it vets every address once, connects to that address only, and checks every redirect. Nothing in the app uses these yet.

- [#226](https://github.com/beatzball/caribou/pull/226) [`2aaa752`](https://github.com/beatzball/caribou/commit/2aaa752f68a197a7ca1f6a5e73dda7af32f91496) Thanks [@beatzball](https://github.com/beatzball)! - Behind the Bluesky flag: the sign-in page has two panels, Mastodon and Bluesky, as a real tablist. The Bluesky callback at `/signin/bluesky` sends `no-store` and `no-referrer`, finishes the sign-in once and goes to `/home`. A Bluesky session that ended shows "Your Bluesky session ended. Sign in again." and keeps the page and the drafts. Sign-out of a Bluesky account deletes its tokens and revokes it at its server. Account names in the rail and on /settings are `@handle` for a Bluesky account and say "Bluesky" to assistive technology. A switch or sign-out that lands on a Bluesky account sends `/local` and `/public` to `/home`; a Bluesky profile or post path is kept only when the new account is Bluesky. The session glue feeds the Bluesky reader veil (`setBlueskyReader`) and answers a cover's Retry by loading the label definitions again. With the flag off nothing changes for Mastodon readers, except one fix: a chunk that fails to load because the page is leaving no longer reloads the old page (Firefox), so it cannot cancel the reader's navigation.

- [#225](https://github.com/beatzball/caribou/pull/225) [`e85a68a`](https://github.com/beatzball/caribou/commit/e85a68a16728b922c63dd58cc2a6489f67f525e4) Thanks [@beatzball](https://github.com/beatzball)! - Bluesky views behind the flag (#184). A Bluesky account's Home is the Following feed, with the new-posts banner and "Many new posts" when a catch-up does not meet the top post. Profiles (posts, replies, media) and threads render on the client for a Bluesky route. The nav hides Local, Public, Search and Lists for a Bluesky account. The status card, the quote card and the profile header apply Bluesky moderation: list filtering, label covers with Show only when allowed, media and card images, avatars and banners, and the reader veil. A timeline or a profile that is empty but has a cursor keeps its "Older posts" anchor and shows the empty notice only at the real end.

- Updated dependencies [[`e85a68a`](https://github.com/beatzball/caribou/commit/e85a68a16728b922c63dd58cc2a6489f67f525e4), [`2aaa752`](https://github.com/beatzball/caribou/commit/2aaa752f68a197a7ca1f6a5e73dda7af32f91496), [`2aaa752`](https://github.com/beatzball/caribou/commit/2aaa752f68a197a7ca1f6a5e73dda7af32f91496)]:
  - @beatzball/caribou-state@0.4.8
  - @beatzball/caribou-bluesky-client@0.1.1

## 0.10.8

### Patch Changes

- [#217](https://github.com/beatzball/caribou/pull/217) [`33f4f1e`](https://github.com/beatzball/caribou/commit/33f4f1eaf98d28970411ca2bef5c54462a236426) Thanks [@beatzball](https://github.com/beatzball)! - The Bluesky libraries now build into their own lazy chunk, `bsky`. A Mastodon page never requests it. A developer flag, `caribou.flag.bluesky` in localStorage, loads it; readers see no change.

- [#221](https://github.com/beatzball/caribou/pull/221) [`fc22415`](https://github.com/beatzball/caribou/commit/fc2241503a9ba90152367ac592e23387bd22062e) Thanks [@beatzball](https://github.com/beatzball)! - `caribou-status-media` gets a no-override mode. With `no-override` set,
  sensitive media stays hidden and has no Show button. Nothing sets it yet,
  so Mastodon posts do not change.

- [#220](https://github.com/beatzball/caribou/pull/220) [`ed5753a`](https://github.com/beatzball/caribou/commit/ed5753ad296d6901607cc59576624bfcfe3a645c) Thanks [@beatzball](https://github.com/beatzball)! - The status card shows a Bluesky post's record card (a feed, list, starter pack or labeler) under its media, and puts a play mark on a Bluesky video card. A Bluesky quote whose author asked to be hidden from signed-out readers shows "This account asked to be seen only by signed-in readers." Mastodon posts are unchanged.

- Updated dependencies [[`ed5753a`](https://github.com/beatzball/caribou/commit/ed5753ad296d6901607cc59576624bfcfe3a645c), [`8bd7867`](https://github.com/beatzball/caribou/commit/8bd7867f1b6179379259278a263ae4e30180fcf9), [`33f4f1e`](https://github.com/beatzball/caribou/commit/33f4f1eaf98d28970411ca2bef5c54462a236426), [`ca653e1`](https://github.com/beatzball/caribou/commit/ca653e14ca39e4586095e94b2e4c11b9fda40338), [`fc22415`](https://github.com/beatzball/caribou/commit/fc2241503a9ba90152367ac592e23387bd22062e), [`33f4f1e`](https://github.com/beatzball/caribou/commit/33f4f1eaf98d28970411ca2bef5c54462a236426), [`ed5753a`](https://github.com/beatzball/caribou/commit/ed5753ad296d6901607cc59576624bfcfe3a645c), [`8bd7867`](https://github.com/beatzball/caribou/commit/8bd7867f1b6179379259278a263ae4e30180fcf9)]:
  - @beatzball/caribou-bluesky-client@0.1.0
  - @beatzball/caribou-mastodon-client@0.4.6
  - @beatzball/caribou-state@0.4.7

## 0.10.7

### Patch Changes

- [#213](https://github.com/beatzball/caribou/pull/213) [`f0a9069`](https://github.com/beatzball/caribou/commit/f0a906960cfe7954928eccb86ddfe660118ac750) Thanks [@beatzball](https://github.com/beatzball)! - The post card, the profile header and the profile act, read relationships and page only through a client on the resource's network, and build Bluesky links by handle or DID. Search and the edit dialog cache the reader's copies with their source. Nothing changes for a Mastodon reader on a Mastodon post.

- [#212](https://github.com/beatzball/caribou/pull/212) [`53e3716`](https://github.com/beatzball/caribou/commit/53e3716f0a522b923201b60249fc2d32c8331d19) Thanks [@beatzball](https://github.com/beatzball)! - A 401 no longer deletes the account's drafts and settings; signing in again finds them. Sign-in stores a new `generation` for each sign-in. A new `caribou:session-expired` handler marks the session expired and keeps the page.

- Updated dependencies [[`f0a9069`](https://github.com/beatzball/caribou/commit/f0a906960cfe7954928eccb86ddfe660118ac750), [`53e3716`](https://github.com/beatzball/caribou/commit/53e3716f0a522b923201b60249fc2d32c8331d19), [`f0a9069`](https://github.com/beatzball/caribou/commit/f0a906960cfe7954928eccb86ddfe660118ac750)]:
  - @beatzball/caribou-mastodon-client@0.4.5
  - @beatzball/caribou-state@0.4.6

## 0.10.6

### Patch Changes

- [#209](https://github.com/beatzball/caribou/pull/209) [`a789261`](https://github.com/beatzball/caribou/commit/a789261653998910ec7d5ae03cb328e4bf180f45) Thanks [@beatzball](https://github.com/beatzball)! - The nav rail, compose dialog and status card read the active client's capabilities. A control the network does not have is hidden. No behavior change for Mastodon.

- [#204](https://github.com/beatzball/caribou/pull/204) [`c553d3f`](https://github.com/beatzball/caribou/commit/c553d3f98db40ee718aeb0ba3df9826a1b37c796) Thanks [@beatzball](https://github.com/beatzball)! - Components and tests name Caribou's own data types from the client package instead of masto's types. No behavior change.

- [#210](https://github.com/beatzball/caribou/pull/210) [`8fbb318`](https://github.com/beatzball/caribou/commit/8fbb3186037511b86f95af495e4cfe1dcf829b7a) Thanks [@beatzball](https://github.com/beatzball)! - Page data carries `nextCursor`. Timelines and profiles hand the server's first cursor to the client, and the "Older posts" link carries the cursor. On `/bookmarks` that link now carries the bookmark id from the Link header, not a status id; this is more correct, and `/bookmarks` does not read `?max_id=`. No other behavior change.

- [#208](https://github.com/beatzball/caribou/pull/208) [`ba34c91`](https://github.com/beatzball/caribou/commit/ba34c911318dcd81f6484b1fd181e2878c957400) Thanks [@beatzball](https://github.com/beatzball)! - Component tests check that client writes get a ref instead of a bare id. No behavior change.

- Updated dependencies [[`a789261`](https://github.com/beatzball/caribou/commit/a789261653998910ec7d5ae03cb328e4bf180f45), [`a789261`](https://github.com/beatzball/caribou/commit/a789261653998910ec7d5ae03cb328e4bf180f45), [`c553d3f`](https://github.com/beatzball/caribou/commit/c553d3f98db40ee718aeb0ba3df9826a1b37c796), [`c553d3f`](https://github.com/beatzball/caribou/commit/c553d3f98db40ee718aeb0ba3df9826a1b37c796), [`8fbb318`](https://github.com/beatzball/caribou/commit/8fbb3186037511b86f95af495e4cfe1dcf829b7a), [`8fbb318`](https://github.com/beatzball/caribou/commit/8fbb3186037511b86f95af495e4cfe1dcf829b7a), [`ba34c91`](https://github.com/beatzball/caribou/commit/ba34c911318dcd81f6484b1fd181e2878c957400), [`ba34c91`](https://github.com/beatzball/caribou/commit/ba34c911318dcd81f6484b1fd181e2878c957400)]:
  - @beatzball/caribou-mastodon-client@0.4.4
  - @beatzball/caribou-state@0.4.5

## 0.10.5

### Patch Changes

- [#162](https://github.com/beatzball/caribou/pull/162) [`4a5d118`](https://github.com/beatzball/caribou/commit/4a5d118c2c482450d4dc20d806159df6f0a16441) Thanks [@beatzball](https://github.com/beatzball)! - `<caribou-button>` takes `pressed`, `label` and `hint`. `pressed` makes a text button a toggle, with the same three states as on `<caribou-icon-button>`. `label` and `hint` name the inner button and give it a tooltip. A post's "edited" mark and the media Show sensitive media, Hide and lightbox Close buttons now use `<caribou-button>`.

- [#161](https://github.com/beatzball/caribou/pull/161) [`7b12e8c`](https://github.com/beatzball/caribou/commit/7b12e8c6978e61d811ee2fe72b78cc16ee53e3de) Thanks [@beatzball](https://github.com/beatzball)! - Add `<caribou-tabs>`, a shared row of link tabs. The profile tabs and the search tabs use it. When the row is too wide for the screen it scrolls, and a shadow at the edge shows more tabs. The search Retry is now a `<caribou-button>`.

- [#166](https://github.com/beatzball/caribou/pull/166) [`3cf8c08`](https://github.com/beatzball/caribou/commit/3cf8c08713c8d4473769c94f5af04f9586a095f6) Thanks [@beatzball](https://github.com/beatzball)! - Add keyboard shortcuts. `j` and `k` move focus to the next and previous post, in every list of posts. `o` or Enter opens the post. `f`, `b` and `r` favourite, boost and reply to it. `n` writes a new post, `/` focuses the search box, and `g` then `h`, `n`, `l` or `s` goes to Home, Notifications, Lists or Search. `?` shows the list of shortcuts. No shortcut fires while you type, while a dialog is open, or with Ctrl, Meta or Alt. A new Keyboard section in Settings turns them off. The right rail's Keyboard shortcuts item now links there.

- [#164](https://github.com/beatzball/caribou/pull/164) [`d8f44c7`](https://github.com/beatzball/caribou/commit/d8f44c7cbbe4e6acd1e4fa29786ebaacaa729ac0) Thanks [@beatzball](https://github.com/beatzball)! - The notification filters (All, Mentions) use the shared `<caribou-button pressed>`. They look and work as before.

- [#168](https://github.com/beatzball/caribou/pull/168) [`729db16`](https://github.com/beatzball/caribou/commit/729db164e22d5c7061a0bf31e3ce919382c8d9d9) Thanks [@beatzball](https://github.com/beatzball)! - Polls. A post shows its poll: options, bars, shares, voters, the end time, the reader's choices, and "Ended". The server renders the results. A signed-in reader on the post's server votes with radio buttons or checkboxes, and can refresh the poll. The compose dialog has a poll builder: options up to the server's limit, a duration, several choices, and hidden totals. A poll and media exclude each other.

- [#167](https://github.com/beatzball/caribou/pull/167) [`6af44c7`](https://github.com/beatzball/caribou/commit/6af44c76bf72cbac4b6905d4546218110e7bc512) Thanks [@beatzball](https://github.com/beatzball)! - Show quote posts (Mastodon 4.5). A quoted post shows as a small card inside the post that quotes it: the author, the text, a media summary and a link to its thread. A quote that shows no post (pending, declined, removed, deleted, not allowed, or by an account the reader blocked or muted) shows a short note. The quoted post's content warning, the reader's filters, mutes and blocks, and the reader's edits and deletes all apply. A quote inside a quoted post is a link, not another card. A signed-in reader gets their own server's quote state, also on a thread page. The server renders the quote, so it works without JavaScript.

- [#160](https://github.com/beatzball/caribou/pull/160) [`7678e84`](https://github.com/beatzball/caribou/commit/7678e8457f17b4a85292c5ba130dcecdb43645d3) Thanks [@beatzball](https://github.com/beatzball)! - The "new posts" banner and the "Switch to" account button in Settings now use the shared `<caribou-button>`. Two small visible changes: both now show the shared keyboard focus ring, and the banner's text uses the app font, so the bar is about 1px taller and gets the shared hover tint.

- Updated dependencies [[`3cf8c08`](https://github.com/beatzball/caribou/commit/3cf8c08713c8d4473769c94f5af04f9586a095f6), [`729db16`](https://github.com/beatzball/caribou/commit/729db164e22d5c7061a0bf31e3ce919382c8d9d9), [`729db16`](https://github.com/beatzball/caribou/commit/729db164e22d5c7061a0bf31e3ce919382c8d9d9), [`6af44c7`](https://github.com/beatzball/caribou/commit/6af44c76bf72cbac4b6905d4546218110e7bc512)]:
  - @beatzball/caribou-state@0.4.4
  - @beatzball/caribou-mastodon-client@0.4.3

## 0.10.4

### Patch Changes

- [#152](https://github.com/beatzball/caribou/pull/152) [`33c430f`](https://github.com/beatzball/caribou/commit/33c430f33b6bc95e79ba80f69f5224033fdb80a8) Thanks [@beatzball](https://github.com/beatzball)! - Edit and delete your own posts. The post menu on your own posts has Edit, Delete and Delete & redraft. Edit opens the compose dialog with the post's text as the server has it now; visibility and media stay as they are. A post with a poll cannot be edited, because Mastodon would remove the poll and its votes. Delete asks first, and focus moves to the next post. Delete & redraft opens a new post with what the deleted one had, saved as a draft at once; it never replaces another unsent draft, and opens first the next time you write a new post. An edited post shows "edited" next to its time; it opens the edit history, newest first.

- [#155](https://github.com/beatzball/caribou/pull/155) [`97df338`](https://github.com/beatzball/caribou/commit/97df33801f763ac23c5b7ad8d70ab2038289b5ff) Thanks [@beatzball](https://github.com/beatzball)! - /notifications groups favourites and boosts on the same post, and follows, into one row: "Alice, Bob and 12 others favourited your post", with a row of avatars. Show all loads and lists everyone in the group. Mentions and other types stay one row each. A muted or blocked account leaves its group.

- [#153](https://github.com/beatzball/caribou/pull/153) [`58ef9e1`](https://github.com/beatzball/caribou/commit/58ef9e13b885ada30c4b4a8b94c9cadfe9ad71dc) Thanks [@beatzball](https://github.com/beatzball)! - Add lists. `/lists` shows your lists, with New list, Edit (title, who to show replies to, and on Mastodon 4.2+ whether to hide the posts from Home) and Delete, which asks first. `/lists/<id>` shows the list's timeline, with its title, Edit list and a Members panel where you can remove an account. A profile's menu has "Add to lists". Lists is in the nav for a signed-in reader. A removed member gets a toast with Undo; a toast can now carry one action button, and such a toast stays until it is used or dismissed.

- [#156](https://github.com/beatzball/caribou/pull/156) [`e551dda`](https://github.com/beatzball/caribou/commit/e551dda63b62327b9fb5ccdfd10901639d4941be) Thanks [@beatzball](https://github.com/beatzball)! - Add search. `/search?q=` has People, Hashtags and Posts tabs, and the address follows the box as you type. A search box sits in the right rail, and Search is in the nav rail (in More on a phone). Pasting a post or profile address opens it in the app. Signed out, search asks the server the public timelines use, which finds people and hashtags but not posts.

- Updated dependencies [[`33c430f`](https://github.com/beatzball/caribou/commit/33c430f33b6bc95e79ba80f69f5224033fdb80a8), [`33c430f`](https://github.com/beatzball/caribou/commit/33c430f33b6bc95e79ba80f69f5224033fdb80a8), [`97df338`](https://github.com/beatzball/caribou/commit/97df33801f763ac23c5b7ad8d70ab2038289b5ff), [`97df338`](https://github.com/beatzball/caribou/commit/97df33801f763ac23c5b7ad8d70ab2038289b5ff), [`58ef9e1`](https://github.com/beatzball/caribou/commit/58ef9e13b885ada30c4b4a8b94c9cadfe9ad71dc), [`58ef9e1`](https://github.com/beatzball/caribou/commit/58ef9e13b885ada30c4b4a8b94c9cadfe9ad71dc), [`e551dda`](https://github.com/beatzball/caribou/commit/e551dda63b62327b9fb5ccdfd10901639d4941be), [`e551dda`](https://github.com/beatzball/caribou/commit/e551dda63b62327b9fb5ccdfd10901639d4941be)]:
  - @beatzball/caribou-mastodon-client@0.4.2
  - @beatzball/caribou-state@0.4.3

## 0.10.3

### Patch Changes

- [#143](https://github.com/beatzball/caribou/pull/143) [`dc9a885`](https://github.com/beatzball/caribou/commit/dc9a8853aae9184e610f10b88c87367d90611b84) Thanks [@beatzball](https://github.com/beatzball)! - Add a `/changelog` page (#68). It shows this app's release notes, newest version first. The newest version is open; the others open with a click. Each version has its own link, such as `/changelog#v0-10-2`, and a link to a closed version opens it. Each change links to its pull request. The page renders the notes as text, never as HTML, and shows only http(s) links. "Updated dependencies" lines are left out.

  Settings has a new About section with the version and a Changelog link, and the right rail links to it too. When a newer version ships than the one you last saw on `/changelog`, the Settings nav item shows a dot (on a phone, the More button shows it too), and a screen reader hears "Settings, new version". The Changelog link on Settings shows the dot as well. Opening `/changelog` clears it. The last version you saw is `lastSeenChangelogVersion` in `caribou.prefs.<userKey>`, so it is per account. A new account starts with the running version as seen, so it gets no dot. Signed out, there is no dot. The dot shows after the page loads and takes no room, so nothing moves.

- [#151](https://github.com/beatzball/caribou/pull/151) [`f8fbc6e`](https://github.com/beatzball/caribou/commit/f8fbc6ed2459145795e587460c06f287ab638123) Thanks [@beatzball](https://github.com/beatzball)! - Fix the changelog parser test. It now checks that no item is an "Updated dependencies" line, instead of searching for those words anywhere. The changelog page's own release note mentions them, which made the test fail on the release branch.

- [#146](https://github.com/beatzball/caribou/pull/146) [`d334e96`](https://github.com/beatzball/caribou/commit/d334e96531bac7d5a864372046fa791ffa3dfdd1) Thanks [@beatzball](https://github.com/beatzball)! - Honor the reader's server filters: a hide filter removes the post, a warn filter shows the filter name with a Show button. Mute and block from a post's menu and from a profile; block asks first. New page `/settings/moderation` lists filters, muted and blocked accounts, with Unmute and Unblock.

- [#150](https://github.com/beatzball/caribou/pull/150) [`1a70cb7`](https://github.com/beatzball/caribou/commit/1a70cb73c72f18a8149749f3d61c5c4cb6a7de11) Thanks [@beatzball](https://github.com/beatzball)! - Fix a flaky e2e test. The theme first-paint check now waits for the first frame before it reads the page color. Before, under load, it could read before that frame and see an empty color.

- [#145](https://github.com/beatzball/caribou/pull/145) [`113e18e`](https://github.com/beatzball/caribou/commit/113e18e83b3d227b8dda7af0ef2c6cd05eeba1d4) Thanks [@beatzball](https://github.com/beatzball)! - New hashtag page at `/tags/<tag>`. It shows the tag's posts with the same timeline as Local and Public. The server paints the first page, so it works without JavaScript. A hashtag in a post now opens this page inside Caribou. The link keeps its real address, so a new-tab click still goes to the instance. A signed-in reader can follow and unfollow the tag. The button changes at once and goes back if the server fails. The tab title is "#tag · Caribou". Case and non-ASCII names work, and a name that cannot be a hashtag says so.

- [#147](https://github.com/beatzball/caribou/pull/147) [`3f7a878`](https://github.com/beatzball/caribou/commit/3f7a87810bb4ad33de399f261a281f2ab4dadfc7) Thanks [@beatzball](https://github.com/beatzball)! - Show a loading screen when `/` opens your timeline: the Caribou logo, a ring that fills while the timeline loads, and "Loading…". It goes to your default timeline (Home, Local or Public) and uses your theme. It stays until the first posts, an error or the empty notice show. While it is up, the keyboard stays on the screen. Leaving the page removes it at once. After 3 s it shows links to your timeline and to sign in, and after 10 s it goes. With reduced motion the ring does not move and there is no fade. Chrome now paints `/` while it opens your timeline; before, the tab stayed blank.

- [#144](https://github.com/beatzball/caribou/pull/144) [`d0bcc11`](https://github.com/beatzball/caribou/commit/d0bcc1141c48f3e600ad5986b251f8bd75e3d947) Thanks [@beatzball](https://github.com/beatzball)! - Add a Settings page at `/settings`. Choose the theme (dark, light or system) and the timeline that opens after sign-in (Home, Local or Public), and see the signed-in account with its actions and sign-out. The theme is set before the first paint, so a page never flashes the other theme. Settings is in the nav rail and in the phone's More menu.

- Updated dependencies [[`d334e96`](https://github.com/beatzball/caribou/commit/d334e96531bac7d5a864372046fa791ffa3dfdd1), [`d334e96`](https://github.com/beatzball/caribou/commit/d334e96531bac7d5a864372046fa791ffa3dfdd1), [`113e18e`](https://github.com/beatzball/caribou/commit/113e18e83b3d227b8dda7af0ef2c6cd05eeba1d4), [`113e18e`](https://github.com/beatzball/caribou/commit/113e18e83b3d227b8dda7af0ef2c6cd05eeba1d4), [`d0bcc11`](https://github.com/beatzball/caribou/commit/d0bcc1141c48f3e600ad5986b251f8bd75e3d947), [`d0bcc11`](https://github.com/beatzball/caribou/commit/d0bcc1141c48f3e600ad5986b251f8bd75e3d947)]:
  - @beatzball/caribou-mastodon-client@0.4.1
  - @beatzball/caribou-state@0.4.2
  - @beatzball/caribou-design-tokens@0.1.2

## 0.10.2

### Patch Changes

- [#136](https://github.com/beatzball/caribou/pull/136) [`67283c2`](https://github.com/beatzball/caribou/commit/67283c2891d2faa37db44895f2efa95eab934b8c) Thanks [@beatzball](https://github.com/beatzball)! - Compose: each attached file's Remove button, Retry button and alt text field now has its own name for screen readers. The name gives the place and the file name, such as "Remove image 2, photo.jpg" and "Alt text for image 2, photo.jpg". Two files with the same name still get different names. A draft saved before this change has no file names, so its controls say "Remove image 1", "Remove video 2" and so on. The visible text is still "Remove".

- [#138](https://github.com/beatzball/caribou/pull/138) [`2126fb9`](https://github.com/beatzball/caribou/commit/2126fb943d0f4d8168d395f25adc731a0fd20efd) Thanks [@beatzball](https://github.com/beatzball)! - Fix a flaky end-to-end test. The test for Enter and Space on the media button now starts waiting for the file chooser before the page loads. Before, on a busy machine, the key press could open the chooser before Playwright was ready to catch it.

- [#140](https://github.com/beatzball/caribou/pull/140) [`3ec8db2`](https://github.com/beatzball/caribou/commit/3ec8db2dd78841e7fc20fcac56b1a62105bda326) Thanks [@beatzball](https://github.com/beatzball)! - Open `/` while signed in, and you now go to `/home`. The check runs in the browser before the sign-in form paints, and Back does not return to `/`. `/?add`, a sign-in error, and a signed-out reader still stay on `/`.

- [#139](https://github.com/beatzball/caribou/pull/139) [`1947217`](https://github.com/beatzball/caribou/commit/19472171d3004a39f192483c69cfa672eaa7302c) Thanks [@beatzball](https://github.com/beatzball)! - Timeline errors behave better. Retry stays in place and keeps focus while it runs. When it works, focus goes to the first new post, to the new-posts button, or to the top of the list. It no longer falls to the page. When it fails again, a screen reader announces the error again. A failed check at the top no longer stops the "Older posts" link. A thread no longer takes a cached copy of itself as fresh data.

- Updated dependencies [[`67283c2`](https://github.com/beatzball/caribou/commit/67283c2891d2faa37db44895f2efa95eab934b8c), [`1947217`](https://github.com/beatzball/caribou/commit/19472171d3004a39f192483c69cfa672eaa7302c)]:
  - @beatzball/caribou-state@0.4.1

## 0.10.1

### Patch Changes

- [#133](https://github.com/beatzball/caribou/pull/133) [`af2f8a8`](https://github.com/beatzball/caribou/commit/af2f8a8b16199131a1de8e6362f3c54c7f63bc15) Thanks [@beatzball](https://github.com/beatzball)! - Fix two phone layout bugs. A link card with a long byline (site and authors) no longer makes the page wider than the screen: the page column no longer grows to fit a wide item. The bottom navigation bar now stays above card and media images, so its items take taps again.

## 0.10.0

### Minor Changes

- [#130](https://github.com/beatzball/caribou/pull/130) [`1e09e37`](https://github.com/beatzball/caribou/commit/1e09e374c00146757deff637bf01a8180147541e) Thanks [@beatzball](https://github.com/beatzball)! - Add an account while signed in (#58, part 3). The account menu's "Add account" link opens `/?add`: a sign-in form with the heading "Add an account", a line that names the account you are signed in as, and a Cancel link back to `/home`. The server field takes the focus when the form opens.
  - Signing in there keeps the accounts you have. The new account becomes active, and the page goes to `/home`.
  - Signing in again to an account you already have does not add it twice. The new token replaces the old one, and the account becomes active.
  - When you cancel or deny at your server, or the sign-in fails, you come back to the add form with a message. Your accounts and the active account do not change.
  - The "signed in as" line fills in after the page loads. Its space is kept from the start, so nothing moves.
  - Plain `/` does not change.

- [#132](https://github.com/beatzball/caribou/pull/132) [`d9da610`](https://github.com/beatzball/caribou/commit/d9da610be8ca29eb3bd9e76b3dc87cc0dbe59841) Thanks [@beatzball](https://github.com/beatzball)! - Finish multi-account (#58, part 4).
  - Sign-in is now bound to the browser that started it. `/api/signin/start` sets a short-lived `caribou.signin` cookie (HttpOnly, SameSite=Lax, path `/api/signin`, Secure on https) with a random nonce, and the OAuth state keeps only its hash. The callback checks it before any token exchange. A sign-in link opened in another browser goes to `/?error=state_mismatch` and changes nothing, so nobody can slip their own account into your browser. Only one sign-in at a time per browser: starting a second one makes the first one's link fail.
  - A sign-in now finishes in the callback's own response: the session is in that page, never in a URL. `/signin/done#token=…` no longer signs anyone in (it only offers "Return to start"), so a link from someone else cannot switch you to their account. The page is `no-store`, `no-referrer`, and has a strict CSP.
  - `/api/signin/start` refuses a request from another site (`403`).
  - A callback with no sign-in cookie at all now says "Finish sign-in in the same browser you started it in, with cookies allowed." (`?error=no_cookie`).
  - "Add account" in the account menu now opens the add form without a full page load, and the server field gets the focus in Safari too.
  - `/?add` with no account signed in (an old link) shows the plain sign-in page.
  - A long handle in "You are signed in as …" wraps to a second line instead of being cut; the full text is also in its tooltip.

- [#127](https://github.com/beatzball/caribou/pull/127) [`e07d7a0`](https://github.com/beatzball/caribou/commit/e07d7a05b7eaecb8e41dbedff2710f3652b1b4b1) Thanks [@beatzball](https://github.com/beatzball)! - Sign-out with more than one account signed in now signs out of the current
  account only. The next account becomes active and the page reloads as that
  account, on the same page when it means the same for any account (home,
  notifications, bookmarks, your profile, the public feeds), else on home. The
  last sign-out goes to `/` as before. A second click while sign-out is still
  running does nothing, so it can no longer sign out of the next account too.
  An expired session (a 401) with another account still signed in now moves to
  that account instead of signing out completely. Sign-out and 401s that happen
  together end in one reload, as the account that is left, with the cookie set
  to its server. When the server changes, a public feed keeps its filters but
  not its page position (`max_id`, `min_id`, `since_id`). A 401 that comes after
  that reload started, but before the new page shows, reloads again as the
  account that is left. A Sign out click in that window does nothing: the old
  page still shows the account that is gone. A page brought back with the browser's
  Back button can sign out again.

  A new `POST /api/instance` sets the instance cookie to a server this
  deployment has an app for, from a same-origin page only; the app uses it to
  point SSR of the public feeds and profiles at the new account's server. When
  that fails twice, the reload goes to home rather than to a public feed of the
  old server. On a full page load, a cookie that names another server than the
  current account's is set to that account's server, so the next load of a
  public feed shows the right server; a reload that starts meanwhile waits for
  it, so the reload's cookie wins. Sign-out still never clears the cookie. Sign-in now saves the
  server name in lower case.

- [#129](https://github.com/beatzball/caribou/pull/129) [`d747558`](https://github.com/beatzball/caribou/commit/d74755853e9ac8936df62a0f1fc5c76f33162b0f) Thanks [@beatzball](https://github.com/beatzball)! - An account menu at the foot of the nav rail. The button shows the current
  account (avatar, name and `@name@server`; only the avatar on a narrow rail).
  It opens a list of the stored accounts, the current one first with a check
  mark. Choosing another account switches to it and reloads the page as that
  account. The menu also has "Add account" (for now, the sign-in page) and
  "Sign out of @name", which replaces the rail's Sign out button. On a phone the same items are at the end of the More menu.
  The rail now stays in view beside the page, so the button is always at the
  foot of the window; in a short window the rail scrolls on its own.
  A switch does nothing while a sign-out, an expired session or another switch
  is already reloading the page, and Sign out does nothing while a switch is.

### Patch Changes

- Updated dependencies [[`e07d7a0`](https://github.com/beatzball/caribou/commit/e07d7a05b7eaecb8e41dbedff2710f3652b1b4b1)]:
  - @beatzball/caribou-state@0.4.0

## 0.9.0

### Minor Changes

- [#125](https://github.com/beatzball/caribou/pull/125) [`43aa8f0`](https://github.com/beatzball/caribou/commit/43aa8f02c7d89007dbfa199caea58f8bf98155f9) Thanks [@beatzball](https://github.com/beatzball)! - The app has its own name and logo. Every browser tab now says "Caribou"
  (the 404 page says "Not found · Caribou") and shows the caribou icon. The
  landing page and the right rail show the logo beside the name. "Add to Home
  Screen" on iOS and Android uses the logo and the name Caribou, from a new
  `site.webmanifest`. A shared link shows the name and the logo in its preview.
  To change the logo, replace `apps/caribou/assets-src/caribou-logo.png` and run
  `pnpm --filter caribou-app icons`.

## 0.8.0

### Minor Changes

- [#122](https://github.com/beatzball/caribou/pull/122) [`0f92f0f`](https://github.com/beatzball/caribou/commit/0f92f0fea3441a8a922e91adb5d6846f856b3e45) Thanks [@beatzball](https://github.com/beatzball)! - A post with a content warning now shows only the warning and a "Show more" button. The text, media and link card stay hidden, and load nothing, until the reader clicks it. "Show less" hides them again, and focus stays on the button. The button tells screen readers if the post is open (`aria-expanded`). Show more also shows sensitive media, which keeps its own Hide button. A boost uses the warning of the boosted post. An opened post stays open when the reader comes back to a cached page; a post with the same id from another instance does not, and a switch of account closes them all. The server renders the post closed, the same as the first client render. Without JavaScript a post with a content warning cannot be opened.

- [#121](https://github.com/beatzball/caribou/pull/121) [`a2cb1d2`](https://github.com/beatzball/caribou/commit/a2cb1d2ff6b230bb1f6b45f30c8c9d69490e7569) Thanks [@beatzball](https://github.com/beatzball)! - Posts with a link now show its preview card under the text: the image, the title, a short description and the site name. A wide image (on a link, video or photo card) goes on top, full width; a small one sits beside the text; a card with no image is text only. The whole card is one link that opens in a new tab, named by its title. The image box keeps its size before the file arrives, so the list does not jump. A post with media shows no card, as on Mastodon. Long links in post text and in profile bios are shortened the way Mastodon and elk show them (no `https://www.`, an ellipsis on a long path). The link still goes to the full URL, a screen reader still reads the full URL, and copying the link text still gives the full URL. The server render of `/local` and `/public` includes the card.

## 0.7.0

### Minor Changes

- [#115](https://github.com/beatzball/caribou/pull/115) [`f06f20c`](https://github.com/beatzball/caribou/commit/f06f20cdba6f0d0ad57ae9ad3baaddcd718d764f) Thanks [@beatzball](https://github.com/beatzball)! - A post's author is now a link. A click on the avatar, the display name or the @handle opens the author's profile inside Caribou, without a full page load. On a boost, the booster's name in the "boosted" line opens the booster's profile. The author block is one real link: middle-click, Cmd-click, copy-link and no-JavaScript all work, a keyboard user tabs to it once, and a screen reader hears the display name and handle.

- [#116](https://github.com/beatzball/caribou/pull/116) [`6f04cc2`](https://github.com/beatzball/caribou/commit/6f04cc22e89869e3b18eb81a22e235df8ea087ed) Thanks [@beatzball](https://github.com/beatzball)! - Posts now show their media under the text: images, video, GIFs (gifv) and audio. One item is full width; two to four share a grid. Each box keeps its size before the file arrives, so the list does not jump. A click on an image opens it large in a lightbox (Esc or Close shuts it, and focus goes back to the image). Media with a description has an ALT button that shows the text. A GIF plays muted on a loop; a click or Enter on it pauses and plays it again. It waits, paused, when the reader asks for reduced motion. Media on a sensitive post stays hidden until the reader clicks "Show sensitive media". Boosts show the boosted post's media, and the server render of `/local` and `/public` includes the media.

## 0.6.1

### Patch Changes

- [#111](https://github.com/beatzball/caribou/pull/111) [`a94f720`](https://github.com/beatzball/caribou/commit/a94f720249286c74ea70ef1b14a7efd5aa9daf43) Thanks [@beatzball](https://github.com/beatzball)! - Link-hint tools such as Vimium now show hints on icon buttons: Reply, Boost, Favourite and Bookmark on each post, the compose toolbar, and a toast's Dismiss. A hit test at the button's centre used to land inside the icon's own shadow root, so the tool decided the button was covered and skipped it. The icon no longer takes pointer hits; clicks, hover, tooltips and keyboard use are unchanged.

## 0.6.0

### Minor Changes

- [#102](https://github.com/beatzball/caribou/pull/102) [`1bf7f0a`](https://github.com/beatzball/caribou/commit/1bf7f0ae0aaea70f1175bae84d363295a4274809) Thanks [@beatzball](https://github.com/beatzball)! - Add a `/bookmarks` page and a Bookmarks item in the nav rail. It lists the
  signed-in user's bookmarks with infinite scroll and says "No bookmarks yet."
  when there are none. Signed out, it shows the sign-in placeholder. Removing a
  bookmark on this page keeps the card, with its button off, so a mistaken tap
  can be undone.

- [#106](https://github.com/beatzball/caribou/pull/106) [`0f8b92f`](https://github.com/beatzball/caribou/commit/0f8b92f06c8bc97e7f465985fa08b0d12d3270c7) Thanks [@beatzball](https://github.com/beatzball)! - The phone nav bar (below 768px) now holds Home, Local, New post, Profile and a More button, so every item fits at 320px. More opens a small menu with Public, Bookmarks and Sign out. It is a native popover: it opens, closes on Escape or a tap outside, and signs out without JavaScript. The new `<caribou-menu>` element builds it. The rail's order is now the same at every width, with New post just above Profile.

- [#103](https://github.com/beatzball/caribou/pull/103) [`20b0f9c`](https://github.com/beatzball/caribou/commit/20b0f9c708b9dde27c2078d611aedfb3992d2f45) Thanks [@beatzball](https://github.com/beatzball)! - A `/notifications` page lists mentions, favourites, boosts, follows, follow requests, ended polls and edits, with an All / Mentions filter. A type the app does not know shows a plain line instead of breaking the list. The list checks for new notifications every 60 seconds while the tab is visible. The nav rail has a Notifications item after Local, also in the phone bar, with an unread count, which clears when the page is shown; screen readers hear "Notifications, 3 unread".

- [#104](https://github.com/beatzball/caribou/pull/104) [`3d3a08f`](https://github.com/beatzball/caribou/commit/3d3a08f1e82ff2bf61b196772403623b5964e098) Thanks [@beatzball](https://github.com/beatzball)! - Going back to Home, Local, Public, a profile or a thread is instant. The page shows what it showed last time at once, then checks for changes in the background. New posts go to the "N new posts" banner, so the list does not move; new replies in a thread appear at the end, and the next visit keeps that order; edits and counts update in place. Back lands where you were. A page older than five minutes says "Updating…" while it refreshes. A failed refresh or page load keeps the list on screen with a Retry button, and does not retry by itself. The cache is cleared when the active account changes.

### Patch Changes

- Updated dependencies [[`1bf7f0a`](https://github.com/beatzball/caribou/commit/1bf7f0ae0aaea70f1175bae84d363295a4274809), [`20b0f9c`](https://github.com/beatzball/caribou/commit/20b0f9c708b9dde27c2078d611aedfb3992d2f45), [`20b0f9c`](https://github.com/beatzball/caribou/commit/20b0f9c708b9dde27c2078d611aedfb3992d2f45), [`3d3a08f`](https://github.com/beatzball/caribou/commit/3d3a08f1e82ff2bf61b196772403623b5964e098), [`1bf7f0a`](https://github.com/beatzball/caribou/commit/1bf7f0ae0aaea70f1175bae84d363295a4274809)]:
  - @beatzball/caribou-mastodon-client@0.4.0
  - @beatzball/caribou-state@0.3.0

## 0.5.2

### Patch Changes

- [#99](https://github.com/beatzball/caribou/pull/99) [`3536af0`](https://github.com/beatzball/caribou/commit/3536af08e3945439ef458b4cda8ce2f23aa6921b) Thanks [@beatzball](https://github.com/beatzball)! - A request for `/_litro/app.js` with any query but exactly this build's `?v=` is now answered `no-store`. During a rolling deploy both builds answer for a short time, so a browser can get the new HTML and then this build's entry from the other container. It still gets a working file, but no longer keeps it under the other build's URL. The bare entry and exactly this build's `?v=` stay `no-cache` with an ETag.

## 0.5.1

### Patch Changes

- [#97](https://github.com/beatzball/caribou/pull/97) [`179ba8a`](https://github.com/beatzball/caribou/commit/179ba8a7fe1901e1626555a42f360ca45772f787) Thanks [@beatzball](https://github.com/beatzball)! - A deploy no longer leaves browsers on the old build. `/_litro/app.js` was cached for a year although its name never changes, so a browser that had it kept loading the old app, whose page chunks the new image no longer has: a tap on Local or Public did nothing until the cache let go. The page now loads the entry as `app.js?v=<build>`, the bare entry is served `no-cache`, and no chunk imports the entry any more. A tab that stays open across a deploy loads the page in full when a page chunk is missing, once.

## 0.5.0

### Minor Changes

- [#94](https://github.com/beatzball/caribou/pull/94) [`df84c76`](https://github.com/beatzball/caribou/commit/df84c76c4a45798b82b69163fafb8f0594f2c364) Thanks [@beatzball](https://github.com/beatzball)! - Status card actions (reply, boost, favourite, bookmark) now use `<caribou-icon-button>`, and the boost attribution icon uses `<caribou-icon>`. Behaviour is the same: signed out, each action stays focusable with its "Sign in to…" hint. Signed in, the tooltip names the action.

  `<caribou-icon-button>` gains `soft-disabled` (stays in the tab order with `aria-disabled`; clicks are swallowed), `hint` (a tooltip in place of the label), `description` (read after the name, from the button's own shadow root) and `variant="ghost"` (borderless and muted; `--caribou-icon-button-pressed-fg` sets the pressed colour). `<caribou-icon>` gains `filled` and `--caribou-icon-fill`.

### Patch Changes

- [#88](https://github.com/beatzball/caribou/pull/88) [`bf683b7`](https://github.com/beatzball/caribou/commit/bf683b76203b9b41276b88054608961789d27811) Thanks [@beatzball](https://github.com/beatzball)! - The compose dialog's Cancel, Retry and Remove buttons now use the shared `<caribou-button>`, so they match Post in size, focus ring and disabled look. The dialog's own button styles are gone.

- [#95](https://github.com/beatzball/caribou/pull/95) [`3abb312`](https://github.com/beatzball/caribou/commit/3abb312d5f3590a83a2da631b0fb5a3f0e46f773) Thanks [@beatzball](https://github.com/beatzball)! - Mobile nav bar answers a tap at once. The tapped item gets a pending look
  while the next page loads; `aria-current` stays on the page that is shown.
  Bar items are 44px square, and the bar keeps clear of the iPhone home
  indicator (`viewport-fit=cover` with safe-area insets).

- [#89](https://github.com/beatzball/caribou/pull/89) [`0fec44c`](https://github.com/beatzball/caribou/commit/0fec44c4d78d2fc9b7396f30b494e5550600521f) Thanks [@beatzball](https://github.com/beatzball)! - The nav rail draws its icons with `<caribou-icon>`, and New post is a
  `<caribou-button variant="primary">`. The pen icon moves into the shared icon
  set as `squarePen`. Below desktop width the rail's labels are clipped instead
  of `display: none`, so the nav links, New post and Sign out keep their
  accessible names where only the icons show.

- [#92](https://github.com/beatzball/caribou/pull/92) [`3ba56a9`](https://github.com/beatzball/caribou/commit/3ba56a9b5aa4c851d8d0a699c0ff395fa4d46fe7) Thanks [@beatzball](https://github.com/beatzball)! - A mention in a post now opens Caribou's own profile page for that account, without a full page load. The post HTML is unchanged, so without JavaScript, or with a modifier key or middle click, the link still goes to the account's instance. Hashtags and other links keep their old behaviour.

  Links in a post or a bio that open a new window now always carry `rel="noopener noreferrer"`, on the server and in the browser, even when the author's server left it out.

- [#90](https://github.com/beatzball/caribou/pull/90) [`b013d78`](https://github.com/beatzball/caribou/commit/b013d78dbe4cf5245c3b6b0c9ba1399df16cf573) Thanks [@beatzball](https://github.com/beatzball)! - Clicking a post's time now opens its thread without a full page load. The status card's permalink is a `<litro-link>`, so the server still sends a real link that works without JavaScript, and a modifier click still opens a new tab.

- [#91](https://github.com/beatzball/caribou/pull/91) [`8cfd930`](https://github.com/beatzball/caribou/commit/8cfd9308d577caa705350cb5f51bc8065f70effd) Thanks [@beatzball](https://github.com/beatzball)! - Move three more buttons onto the shared controls. The toaster's Dismiss is a
  `<caribou-icon-button>`; the profile Follow button is a `<caribou-button>`,
  primary for "Follow" and secondary for "Following" and "Requested", and still
  reads "Unfollow" under the pointer or keyboard focus; the landing page's Sign
  in is a primary submit `<caribou-button>` that shows a spinner while it
  connects. The README notes that `<caribou-button>` cannot submit a form
  without JavaScript.
- Updated dependencies [[`3ba56a9`](https://github.com/beatzball/caribou/commit/3ba56a9b5aa4c851d8d0a699c0ff395fa4d46fe7)]:
  - @beatzball/caribou-mastodon-client@0.3.0
  - @beatzball/caribou-state@0.2.3

## 0.4.1

### Patch Changes

- [#86](https://github.com/beatzball/caribou/pull/86) [`9b13b5f`](https://github.com/beatzball/caribou/commit/9b13b5f5ea0ea8e65c3c06778fcac57c4fd51ebe) Thanks [@beatzball](https://github.com/beatzball)! - A stale 401 no longer signs out the current session. The 401 handler removes only the session that got the 401, and only while it still has the same token. It redirects to `/` with the "session expired" banner only when that session was the active one. A 401 for another stored session, or for a replaced token, changes nothing on screen, and no longer blocks a later real 401.

- Updated dependencies [[`9b13b5f`](https://github.com/beatzball/caribou/commit/9b13b5f5ea0ea8e65c3c06778fcac57c4fd51ebe)]:
  - @beatzball/caribou-state@0.2.2

## 0.4.0

### Minor Changes

- [#84](https://github.com/beatzball/caribou/pull/84) [`74f0e25`](https://github.com/beatzball/caribou/commit/74f0e257838d5f814879499880b48321563268c8) Thanks [@beatzball](https://github.com/beatzball)! - Add the first shared UI web components: `<caribou-button>` (primary,
  secondary and danger variants, a loading state, form submit through
  `ElementInternals`), `<caribou-icon-button>` (required label as accessible
  name and tooltip, optional pressed state and count) and `<caribou-icon>`.
  The compose dialog's media, content-warning and Post buttons now use them.

## 0.3.2

### Patch Changes

- [#81](https://github.com/beatzball/caribou/pull/81) [`557fca4`](https://github.com/beatzball/caribou/commit/557fca48d623b081a5033b9cb589d115a75230c4) Thanks [@beatzball](https://github.com/beatzball)! - The compose toolbar now uses icon buttons, like Mastodon's composer. The "CW" text button is a warning icon named "Content warning", with a tooltip and a clear pressed look. "Add media" is an image icon named "Add images or video"; the file picker still opens with Enter or Space. All toolbar buttons share one hit area, larger on touch screens.

## 0.3.1

### Patch Changes

- [#75](https://github.com/beatzball/caribou/pull/75) [`cbaf05a`](https://github.com/beatzball/caribou/commit/cbaf05ac7ec2f2ce06fa5e27bd8f1793ba48ae87) Thanks [@beatzball](https://github.com/beatzball)! - Fix compose and the post cards for a real sign-in. Sign-in stores the session with `account: null`, and the new code read the account without a check: every post card threw on load, and New post and Reply did nothing. The cards, the profile header and the compose dialog now work without the account. The app also loads the account in the background (`verify_credentials`) and stores it, so compose then starts from the account's default visibility.

- Updated dependencies [[`cbaf05a`](https://github.com/beatzball/caribou/commit/cbaf05ac7ec2f2ce06fa5e27bd8f1793ba48ae87), [`cbaf05a`](https://github.com/beatzball/caribou/commit/cbaf05ac7ec2f2ce06fa5e27bd8f1793ba48ae87)]:
  - @beatzball/caribou-mastodon-client@0.2.1
  - @beatzball/caribou-state@0.2.1

## 0.3.0

### Minor Changes

- [#72](https://github.com/beatzball/caribou/pull/72) [`c5b45e3`](https://github.com/beatzball/caribou/commit/c5b45e36ad1d82e2f122d9847ca6bce0941329e3) Thanks [@beatzball](https://github.com/beatzball)! - Add the compose dialog. Open it with the New post button in the nav rail,
  the `n` key, or a `caribou:compose` event (reply mode shows the post,
  prefills the mentions and keeps its visibility). It starts from the
  account's default visibility, counts characters the way Mastodon does
  (grapheme clusters, 23 per link) against the instance limit, has a content warning,
  visibility, and media with alt text, posts with Ctrl/Cmd+Enter, saves all alt
  text before it posts, and keeps the draft on Esc or on an error. A draft
  stays with the account it was started for.

- [#71](https://github.com/beatzball/caribou/pull/71) [`a46114c`](https://github.com/beatzball/caribou/commit/a46114c9a3177ba516911a02bc68ad2b066682ab) Thanks [@beatzball](https://github.com/beatzball)! - Follow and unfollow from a profile. The profile header shows Follow, Following (Unfollow under the pointer or focus) or Requested, and "Follows you". The button appears after mount for a signed-in reader and never on the reader's own profile. On a profile from another instance the header first looks the account up on the reader's server; when that server does not know it, there is no button.

- [#70](https://github.com/beatzball/caribou/pull/70) [`1541e71`](https://github.com/beatzball/caribou/commit/1541e716563a98ff0b7b685842aa9462e78d499a) Thanks [@beatzball](https://github.com/beatzball)! - Every post now has a reply, boost, favourite and bookmark button, with counts.
  They work when you are signed in to the instance the post came from; otherwise
  they are dimmed and say "Sign in to …". Boost is off for direct posts and for
  other people's followers-only posts. Reply opens compose through the
  `caribou:compose` event. A new toaster shows `caribou:toast` messages, for
  example when an action fails and is rolled back. Info messages close after
  5 seconds; errors stay until you close them.

### Patch Changes

- Updated dependencies [[`c5b45e3`](https://github.com/beatzball/caribou/commit/c5b45e36ad1d82e2f122d9847ca6bce0941329e3), [`c5b45e3`](https://github.com/beatzball/caribou/commit/c5b45e36ad1d82e2f122d9847ca6bce0941329e3), [`a46114c`](https://github.com/beatzball/caribou/commit/a46114c9a3177ba516911a02bc68ad2b066682ab), [`a46114c`](https://github.com/beatzball/caribou/commit/a46114c9a3177ba516911a02bc68ad2b066682ab), [`1541e71`](https://github.com/beatzball/caribou/commit/1541e716563a98ff0b7b685842aa9462e78d499a), [`1541e71`](https://github.com/beatzball/caribou/commit/1541e716563a98ff0b7b685842aa9462e78d499a)]:
  - @beatzball/caribou-mastodon-client@0.2.0
  - @beatzball/caribou-state@0.2.0

## 0.2.4

### Patch Changes

- [#44](https://github.com/beatzball/caribou/pull/44) [`fce40c5`](https://github.com/beatzball/caribou/commit/fce40c5668f7ab00414d0f1e686b1f3f1b50496d) Thanks [@beatzball](https://github.com/beatzball)! - Raise the `vite` floor to `^8.1.6` to match litro 0.17.4, which raised its own floor for security advisories. The live SSR thread test now picks a post that really is a reply with a visible parent, instead of the newest entry on the replies tab. The litro patch's comments now say the root index maps to `page-index`; the patched code is unchanged.

## 0.2.3

### Patch Changes

- [#42](https://github.com/beatzball/caribou/pull/42) [`f8af434`](https://github.com/beatzball/caribou/commit/f8af43442f123455f009ff9dd9c7f608ea5d94fa) Thanks [@beatzball](https://github.com/beatzball)! - Bump `@beatzball/litro` to 0.17.4. Litro now maps `pages/@[handle].ts` to `/@:handle` itself, so the local patch keeps only the change that makes `pages/index.ts` register `page-index` instead of `page-home`.

## 0.2.2

### Patch Changes

- [#39](https://github.com/beatzball/caribou/pull/39) [`c37daa3`](https://github.com/beatzball/caribou/commit/c37daa34b1f7dd072eab8b20f56cd73d30cf021c) Thanks [@beatzball](https://github.com/beatzball)! - Keep "Older posts" a plain link on a profile from another instance. The server fetches `/@alice@other.host` from `other.host`, so its account and status ids belong to that host. A client signed in elsewhere paged them against its own server and got another account's posts or a 404. `<caribou-profile>` now takes an `instance` attribute from the page and pages in place only when the signed-in client's server is that host; otherwise the link leads to the next server-rendered page, as it does without JavaScript.

- [#40](https://github.com/beatzball/caribou/pull/40) [`788968e`](https://github.com/beatzball/caribou/commit/788968ea37ce6ded5f61c44572a58bbfdba67bba) Thanks [@beatzball](https://github.com/beatzball)! - Keep the server-only sanitizer out of the client bundle. The pages reach
  `server/lib/sanitize.ts` with a dynamic `import()`, so the browser never
  downloaded it, but Vite still emitted the jsdom-backed module as a 2.7 MB
  lazy chunk in `dist/client/assets`. The client build now resolves it to a
  throwing stub, the same way it already stubs `unstorage`; the server and the
  unit tests keep the real module.
- Updated dependencies [[`23d7908`](https://github.com/beatzball/caribou/commit/23d7908bd1a7c62015f33c4e2047185fb2ed4b08), [`23d7908`](https://github.com/beatzball/caribou/commit/23d7908bd1a7c62015f33c4e2047185fb2ed4b08)]:
  - @beatzball/caribou-ui-headless@0.2.3
  - @beatzball/caribou-design-tokens@0.1.1

## 0.2.1

### Patch Changes

- [#36](https://github.com/beatzball/caribou/pull/36) [`ac3f091`](https://github.com/beatzball/caribou/commit/ac3f091b5ece96ed609495480c8ad931652a9915) Thanks [@beatzball](https://github.com/beatzball)! - The hydration e2e spec also checks that every Lit element class on the page carries the hydration support (`defer-hydration` in `observedAttributes`), which names the unpatched classes when the bootstrap breaks.

- [#35](https://github.com/beatzball/caribou/pull/35) [`ecd77b8`](https://github.com/beatzball/caribou/commit/ecd77b8a14ee4205e6348213cd136f46cc47206c) Thanks [@beatzball](https://github.com/beatzball)! - An unmatched path now answers with status 404, not 200. The 404 page is unchanged; the path it echoes is HTML-escaped.

## 0.2.0

### Minor Changes

- [#29](https://github.com/beatzball/caribou/pull/29) [`94762db`](https://github.com/beatzball/caribou/commit/94762db73f043fecff07471a3b3254549eed1bac) Thanks [@beatzball](https://github.com/beatzball)! - New app: Caribou on Litro's Lit adapter (`@beatzball/litro` 0.17.2, Vite 8), built beside `caribou-elena` so the two can be compared route by route before the deploy switches over. This release carries the scaffold, the server routes, the app shell with both rails, the landing and sign-in flow, and the static pages.

- [#31](https://github.com/beatzball/caribou/pull/31) [`0651d89`](https://github.com/beatzball/caribou/commit/0651d89bde1fbe897072d2184acb3b305a996edc) Thanks [@beatzball](https://github.com/beatzball)! - Profile and thread on the Lit app: `/@handle` and `/@handle/:statusId`. The thread now arrives from the server fully rendered — ancestors, the focused post, then replies. Profile tab links and the "Older posts" link keep their `@`, and "Older posts" stays a working link for a reader who is not signed in.

- [#32](https://github.com/beatzball/caribou/pull/32) [`11ffdf8`](https://github.com/beatzball/caribou/commit/11ffdf867b0dbfdb685b3e50d8fe89beabc1ef56) Thanks [@beatzball](https://github.com/beatzball)! - `caribou-app` is now the only Caribou app. The Elena app (`caribou-elena`), the `elena-morph-spec` package and the 499-line patch on `@beatzball/litro` 0.9.1 are removed. The root `dev`, `preview` and `test:e2e` scripts, CI and the Docker smoke test all point at `apps/caribou`.

- [#30](https://github.com/beatzball/caribou/pull/30) [`b328bf6`](https://github.com/beatzball/caribou/commit/b328bf61790a0f6e46b9fa0140169dd9278066c8) Thanks [@beatzball](https://github.com/beatzball)! - Timelines on the Lit app: `/home`, `/local` and `/public`, with the status card, the timeline and the new-posts banner. `/local` and `/public` arrive from the server with their cards rendered, and the "Older posts" link stays a working link for a reader who is not signed in.

### Patch Changes

- Updated dependencies [[`11ffdf8`](https://github.com/beatzball/caribou/commit/11ffdf867b0dbfdb685b3e50d8fe89beabc1ef56)]:
  - @beatzball/caribou-ui-headless@0.2.2
