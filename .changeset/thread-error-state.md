---
"@beatzball/caribou-state": patch
---

The thread store publishes the post and its context separately, each as soon as it is ready. `load()` after a failure asks only for the part that is not ready, and two calls at once share one request.
