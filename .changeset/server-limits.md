---
"caribou-app": patch
---

The server is steadier. When a server has several addresses and the first one does not answer, the next one is tried after 1.5 seconds. The cache of answers from other servers has a size limit, and old answers leave the memory. Sign-ins that nobody finished are removed from the disk, and one address can start at most 30 sign-ins per minute.
