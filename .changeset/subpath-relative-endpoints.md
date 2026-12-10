---
"trifid-plugin-yasgui": patch
"trifid-plugin-graph-explorer": patch
"trifid-plugin-spex": patch
"@zazuko/trifid-plugin-ckan": patch
---

Resolve a root-relative endpoint URL (such as the default `/query`) under the subpath of the instance (`server.subpath`), like the endpoints configured in `globals.endpoints`.
Before, these plugins used the endpoint at the root of the host, outside of the instance.
