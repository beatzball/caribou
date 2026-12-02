---
"caribou-app": patch
---

A tap on a link right after a page loads no longer does nothing. When the app took over the page while your finger or mouse button was still down, the browser did not count the tap as a click. The app now waits for the release before it takes over, for at most a second.

A tap or a key press while a slow page is leaving no longer sends you back to the page you left. Since the last fix, such a tap could turn off the guard that stops a reload while the page is leaving. The guard now turns on again when the page really goes.
