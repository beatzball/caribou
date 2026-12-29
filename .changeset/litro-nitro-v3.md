---
"caribou-app": minor
---

Caribou runs on Litro 0.20.1, with Nitro v3 and h3 v2 under it. The app needs Node 22.22.0 or newer.

- Pages, sign-in and the API answer as before. An error answer has the same security headers as every other answer, and `cache-control: no-cache`.
- The JSON body of an error has `status` and `statusText` in place of `statusCode` and `statusMessage`.
- A handle that an address writes as `%40alice` opens the profile. Before, it was a "not found" page.
- An address with a broken `%` code gets a short 400 answer, not a page.
