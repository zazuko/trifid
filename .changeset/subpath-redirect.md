---
'trifid-core': patch
---

Redirect the subpath without its trailing slash to the subpath: with `server.subpath: /SUBPATH`, a `GET` request to `/SUBPATH` is redirected to `/SUBPATH/` (with a `302`, keeping the query string), instead of answering with a `404`.
