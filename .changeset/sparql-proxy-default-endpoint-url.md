---
"@zazuko/trifid-plugin-sparql-proxy": patch
---

Fix the configuration of multiple endpoints: the URL of the `default` endpoint is now read from `endpoints.default.url`.
Before, the plugin failed to start with `Missing endpoints.default.url parameter` unless the same URL was also set in `endpointUrl`.
