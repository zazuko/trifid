---
'@zazuko/trifid-entity-renderer': patch
---

With `collectionPaging`, a description of the collection that the endpoint sends but that cannot be read is answered with a `502 Bad Gateway`, as the other failures of the endpoint, instead of a `500 Internal Server Error`.
