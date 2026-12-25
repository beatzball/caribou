---
"caribou-app": patch
---

Load the compose dialog only when it is needed. Signed-out readers no longer download it. For signed-in readers it loads when the page is idle, and an early press on New post or Reply still opens it.
