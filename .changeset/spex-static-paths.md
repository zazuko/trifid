---
'trifid-plugin-spex': patch
---

Load the static files of SPEX from `/spex/static/` (under the subpath of the instance) in the page, instead of from a path relative to the page: with other `paths`, such as `/explorer/`, the page did not find them.
