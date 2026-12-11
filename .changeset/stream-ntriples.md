---
"@zazuko/trifid-entity-renderer": minor
---

Stream the N-Triples output (`?format=nt` or `Accept: application/n-triples`).

The triples are now sent while the endpoint returns them, instead of once the whole description has been loaded in memory and serialized, so that large resources, such as collections with many members, can be downloaded.
When the client goes away, the query to the endpoint is stopped.

The N-Triples output no longer contains graph names when the endpoint answers with N-Quads (as the previous default `resourceGraphQueryAcceptHeader` asked for): they were written in the output, which made it invalid N-Triples.
