---
"@beatzball/caribou-bluesky-client": minor
---

`beginSignIn` takes a `signal` and a `navigate` function. After the signal aborts, it never sends the reader away, and it takes the request back. It now uses the SDK's `authorize` and not its `signIn`.
