---
'@zazuko/trifid-plugin-sparql-proxy': patch
---

Only pass on the `Content-Type` of the endpoint for SPARQL results, RDF and plain text, and send the responses with an `X-Content-Type-Options: nosniff` header.
Any other type, such as the `text/html` of an error page, is now sent as `text/plain`, with its `charset`, so that a browser never runs a page of the endpoint, which may contain a part of the query, from the origin of the instance.
A response without a `Content-Type` is sent as `text/plain` too.
