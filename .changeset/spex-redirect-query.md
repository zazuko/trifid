---
'trifid-plugin-spex': patch
---

Keep the query string when redirecting to the URL with a trailing slash: `/spex?…` now redirects to `/spex/?…`, instead of `/spex/`.
