---
'trifid': patch
---

The `docker-fetch` instance now loads its triples into its named graph (`http://example.com/graph`) instead of the default graph.
The entity renderer looks for the labels of the linked resources in the named graphs, so they were never shown with this instance.
Queries without a `GRAPH` clause still match all the data.
