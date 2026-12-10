---
"trifid-handler-fetch": patch
---

Detect CONSTRUCT and DESCRIBE queries from their query form, instead of looking for these words anywhere in the query.
A SELECT or ASK query that contains them, for example in an IRI, a literal or a comment, is no longer answered as a graph.
