---
"trifid-core": patch
---

Template engine fixes:

- The partials configured in `template.partials` are now loaded before the instance starts: a missing partial file now makes the startup fail with a clear error, instead of an unhandled rejection.
- The `ifEquals` helper now renders its block with the current context: before, the variables used inside the block were empty.
