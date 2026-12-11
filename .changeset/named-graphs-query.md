---
"@zazuko/trifid-entity-renderer": minor
---

Read the named graphs of a resource with a query of their own, and ask the endpoint for N-Triples.

The table of the named graphs (`showNamedGraphs`) used to be built from the graph names of the `DESCRIBE` answer, requested as N-Quads.
Some endpoints, such as QLever, could not answer with N-Quads, and others, such as Oxigraph, answer with all the triples in the default graph, so the table showed them all in the default graph.

- The `DESCRIBE` query now asks for `application/n-triples, text/turtle;q=0.9` by default (`resourceGraphQueryAcceptHeader` and `containerGraphQueryAcceptHeader`), and the answer is still parsed according to its `Content-Type`.
  The TriG and JSON-LD outputs therefore no longer contain graph names.
  To keep them, set `resourceGraphQueryAcceptHeader: application/n-quads`, if the endpoint supports it.
- The table comes from the new `namedGraphsQuery` option, a `SELECT` query that counts the triples of the resource in each named graph by default. It only runs when the table is shown, and the page is shown without the table if it fails.
- The table only lists named graphs: it no longer has a "Default graph" row, and is not shown when the resource is in no named graph.
