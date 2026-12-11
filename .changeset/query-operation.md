---
"trifid-core": minor
---

Choose how SPARQL queries are sent to an endpoint, with the `operation` option: `get` (by default), `postUrlencoded` or `postDirect`, as in the SPARQL protocol.

It can be set for each endpoint, in `globals.endpoints`, or for one query, with the `operation` option of the `query` function given to plugins.
`POST` requests keep long queries out of the URL, which servers and proxies limit in length.
