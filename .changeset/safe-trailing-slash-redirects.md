---
'trifid-plugin-yasgui': patch
'trifid-plugin-spex': patch
'trifid-plugin-graph-explorer': patch
'@zazuko/trifid-plugin-sparql-proxy': patch
---

The redirects that add or remove the trailing slash of the page always lead to a path on the instance.
A forged `Host` or `X-Forwarded-Host` header could make the `Location` start with `//`, which browsers follow to another site.
