---
"trifid": patch
---

Fix the base IRI option of the fetch handler in the `tbbt` and `docker-fetch` example configurations: the key is now `baseIri`.
Before, it was spelled `baseIRI`, which the fetch handler ignores, so relative IRIs in the loaded file were not resolved against `http://localhost:8080`.
