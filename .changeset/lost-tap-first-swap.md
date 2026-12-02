---
"caribou-app": patch
---

A click on a link right after a page loads no longer does nothing. When the app took over the page between the press and the release of the mouse button, the browser did not count it as a click. The app now waits for the release before it takes over, for at most a second.

The app also marks a page as leaving when the browser hides it, not only when the leave starts. This is a safety step for the guard that stops a reload while a page is leaving.
