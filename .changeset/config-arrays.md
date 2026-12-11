---
'trifid-core': minor
---

When a configuration extends other files, and when the `globals` are merged into the configuration of a plugin, a list now replaces the earlier list as a whole: it was merged item by item, so that a list of `en` and `de` over a list of `en`, `fr`, `de` and `it` gave `en`, `de`, `de` and `it`.
Objects are still merged deeply.
