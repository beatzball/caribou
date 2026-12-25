---
"@beatzball/caribou-state": patch
---

`createThreadStore` takes `accept`, a check on the post it reads. A post that fails the check ends as `not_found`. `createThreadStore` and `createProfileStore` take `elsewhere`, for posts from a server that is not the reader's: they stay in the store and out of the shared cache.
