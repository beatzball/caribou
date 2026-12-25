---
"caribou-app": patch
---

Links to Mastodon posts now open for visitors who are not signed in, and for people on another server. The link names the author's server and the post's id there, and Caribou reads the post from that server. A post by another author is never shown in its place. When Caribou cannot read the post, the page links to the author's server. The check of an address is stricter, and posts from another server stay out of the reader's cache.
