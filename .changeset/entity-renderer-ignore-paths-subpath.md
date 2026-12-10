---
"@zazuko/trifid-entity-renderer": patch
---

The default value of `ignorePaths` now includes the subpath: with `server.subpath: /SUBPATH`, it is `["/SUBPATH/query"]` instead of `["/query"]`, which never matched.
