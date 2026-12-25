---
"@beatzball/caribou-state": patch
---

`ThreadStore.readAgain()` reads the post and its replies again for a kept thread that has no page data. A post that is gone ends as `not_found`; any other failure keeps it.
