---
"@beatzball/caribou-state": patch
---

A Mastodon post whose answer comes after the account changed is not cached or announced. `caribou:posted` now carries `userKey`, the account that sent the post, and `ThreadStore.addOwn(reply, by)` takes only a reply from its own account.
