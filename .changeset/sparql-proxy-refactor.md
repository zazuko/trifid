---
"@zazuko/trifid-plugin-sparql-proxy": patch
---

Split the plugin into modules (configuration, endpoints, service description and query), with unit tests.

This also fixes a bug: the default configuration was shared between instances, so an instance configured with `username` and `password` could send its `Authorization` header to the endpoint of another instance in the same process.
