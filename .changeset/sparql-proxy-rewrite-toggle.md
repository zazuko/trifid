---
"@zazuko/trifid-plugin-sparql-proxy": patch
---

Answer with a 400 error, instead of a 500 error, when a request asks for rewriting with `rewrite=true` but no `datasetBaseUrl` is configured for the endpoint.
