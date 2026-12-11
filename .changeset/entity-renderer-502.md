---
'@zazuko/trifid-entity-renderer': minor
---

Answer the failures of the SPARQL endpoint with a `502 Bad Gateway`, instead of a `404 Not Found` that a cache could keep for a resource that exists.
This covers the existence check, the redirect and the description queries, the queries of a collection page, and a description that cannot be read.
Other errors, such as a template that cannot be rendered, are given to the errors handler of Trifid, which answers with a `500 Internal Server Error`.
