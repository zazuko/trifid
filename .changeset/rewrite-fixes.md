---
'trifid-core': patch
---

Fix the rewriting of query results, when `datasetBaseUrl` is rewritten:

- the values of SELECT results are rewritten everywhere, not only at their first occurrence;
- the rewritten response of a CONSTRUCT or DESCRIBE query can be read with `for await`, as its type says;
- IRIs with a fragment, such as `https://example.com/resource#this`, are rewritten too.
