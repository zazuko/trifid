---
"@zazuko/trifid-plugin-ckan": patch
"trifid-plugin-graph-explorer": patch
"@zazuko/trifid-markdown-content": patch
"trifid-plugin-spex": patch
"trifid-plugin-yasgui": patch
---

Declare `trifid-core` as a dependency: the plugin imports `joinSubpath` from it at runtime, which could fail to resolve when it was only a development dependency.
