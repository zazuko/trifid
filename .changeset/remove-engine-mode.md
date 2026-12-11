---
"@zazuko/trifid-plugin-sparql-proxy": minor
---

Remove the experimental `TRIFID_ENGINE_MODE` environment variable.

With `TRIFID_ENGINE_MODE=qlever`, the proxy replaced the `Accept` header of every query that did not ask for JSON results with `text/turtle`, for QLever versions that failed on other formats.
The proxy no longer replaces the `Accept` header of the client: it sends it to the endpoint, or `application/sparql-results+json` when the client sends none, unless a `format` query parameter selects another one.
The entity renderer no longer needs it, as it asks for `application/n-triples, text/turtle;q=0.9`, and current QLever versions answer an unsupported format with Turtle instead of failing.
