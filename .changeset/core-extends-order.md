---
"trifid-core": patch
---

When a configuration extends several files, a later file now overrides an earlier one for `globals`, `server` and `template`, as it already did for `plugins`.
Before, an earlier file won for `globals`, `server` and `template`.
