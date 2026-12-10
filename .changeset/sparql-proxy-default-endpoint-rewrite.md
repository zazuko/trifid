---
"@zazuko/trifid-plugin-sparql-proxy": minor
---

The `default` entry of `endpoints` now supports `datasetBaseUrl`, `rewrite` and `allowRewriteToggle`, like the other endpoints.
Before, these values were ignored for the default endpoint, which always used the top-level values.
If they are not set, the top-level values are still used.
