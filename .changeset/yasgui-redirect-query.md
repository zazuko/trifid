---
'trifid-plugin-yasgui': patch
---

Keep the query string when redirecting to the URL with a trailing slash: `/sparql?…` now redirects to `/sparql/?…`, instead of `/sparql/`.
