---
'caribou-app': patch
---

Pages and scripts arrive in fewer bytes: the server sends its HTML in larger pieces, which compress better, and scripts are compressed at build. The server also stops rendering a page when the reader leaves.
