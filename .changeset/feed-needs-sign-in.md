---
"caribou-app": patch
---

Local, Public and tag pages now work for servers that give these feeds only to signed-in people. With an account on Mastodon active, the browser loads the feed itself. Signed out, the page says that the server needs a sign-in. Retry on these pages now loads the page again; before, it did nothing.
