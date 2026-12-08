---
"@zazuko/trifid-markdown-content": patch
---

Upgrade `hast-util-select` to v7.

Selectors configured in `classes` that use a namespace (`svg|a`) or a column combinator (`col || td`) are now rejected with an error, instead of silently matching nothing.
