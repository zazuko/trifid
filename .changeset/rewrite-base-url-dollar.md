---
'trifid-core': patch
---

Fix the rewriting of IRIs with a `datasetBaseUrl` that contains a `$`, which was read as a replacement pattern (`$&` inserted the matched origin), or a fragment, which is now dropped as the query string is.
