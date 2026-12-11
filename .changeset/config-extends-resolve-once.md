---
'trifid-core': patch
---

Resolve the values of an extended configuration file only once: a value such as `env:NAME` whose result starts with a prefix (`env:`, `file:` or `cwd:`) is no longer resolved a second time.
