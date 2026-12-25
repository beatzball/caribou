---
"@beatzball/caribou-state": patch
---

The check for new posts loses none on a server that ignores `min_id` or reads it as `since_id`: posts it left out make a gap. A page that the server emptied no longer stops the checks. `createTimelineStore` takes `elsewhere`, for a feed page from a server that is not the reader's: its posts stay in the store and out of the shared cache.
