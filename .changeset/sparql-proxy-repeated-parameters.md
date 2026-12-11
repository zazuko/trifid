---
'@zazuko/trifid-plugin-sparql-proxy': patch
---

A query parameter given more than once uses its first value.
A repeated `endpoint` parameter (`?endpoint=a&endpoint=b`) failed with a `500 Internal Server Error`, and a repeated `query` parameter was sent to the endpoint as the values joined with a comma.
A `format` parameter that is not one of the configured `formats`, such as `?format=constructor`, is ignored, and the `Accept` header of the client is used.
