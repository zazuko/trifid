---
'trifid-core': patch
---

Resolve the promise of the `notFound` function given to the plugins at once when the client is already gone, or the response already sent, instead of never.
