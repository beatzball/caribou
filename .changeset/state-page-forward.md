---
"@beatzball/caribou-state": patch
---

Fix lost posts when more than one page arrives between two checks of a Mastodon timeline. A check now pages forward from the newest known post. When too many posts came in, or the page data does not reach the newest known post, the new posts are a gap: applying them replaces the list, and older pages bring the rest.
