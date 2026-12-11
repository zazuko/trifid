---
'@zazuko/trifid-entity-renderer': patch
---

Without a `datasetBaseUrl`, `rewrite: auto` disables the rewriting, as documented.
The rewriting was enabled with nothing to replace: the values of the SELECT queries, such as the location of a redirect, got the URL of the instance inserted between each of their characters.
`rewrite: true` without a `datasetBaseUrl` now fails at startup with a clear message, as in the rest of Trifid, instead of corrupting the responses.
