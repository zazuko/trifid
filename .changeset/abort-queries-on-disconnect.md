---
"@zazuko/trifid-entity-renderer": patch
"@zazuko/trifid-plugin-sparql-proxy": patch
---

Abort the SPARQL queries of a request when the client goes away, so that the endpoint does not keep running them.

- The SPARQL proxy aborts the proxied query, without logging an error.
- The entity renderer aborts its queries (the existence check, the redirect, the description, the queries of a collection page, the named graphs and the labels).
- When a label query fails or times out, the label loader now also aborts the queries already running, instead of only dropping the ones that had not started yet. The page is still rendered with the labels fetched so far.
