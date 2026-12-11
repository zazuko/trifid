---
'trifid-plugin-graph-explorer': patch
---

Keep the query string when redirecting to the URL with a trailing slash: `/graph-explorer?resources=…` now redirects to `/graph-explorer/?resources=…`, instead of `/graph-explorer/`, which lost the resources to show.
