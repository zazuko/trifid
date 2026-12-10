---
"trifid-handler-fetch": patch
---

Fix the `graphName` option: the data is now loaded into that named graph.
Before, the plugin failed to start when `graphName` was set without `unionDefaultGraph: true`, because the graph name was given to Oxigraph as a string instead of a named node.
