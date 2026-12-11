---
"@zazuko/trifid-plugin-sparql-proxy": minor
---

Remove the experimental `TRIFID_ENGINE_MODE` environment variable.

With `TRIFID_ENGINE_MODE=qlever`, the proxy replaced the `Accept` header of every query that did not ask for JSON results with `text/turtle`, for QLever versions that failed on other formats.
The proxy now always sends the `Accept` header of the client to the endpoint.
The entity renderer no longer needs it, as it asks for `application/n-triples, text/turtle;q=0.9`, and current QLever versions answer an unsupported format with Turtle instead of failing.
