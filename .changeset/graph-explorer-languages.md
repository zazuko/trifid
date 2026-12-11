---
'trifid-plugin-graph-explorer': patch
---

Ignore `globals.languages`, which is merged into the configuration of the plugin: it is not a list of languages for Graph Explorer, which got `{ default, supported }` instead of its default list of languages.
Without `language`, the language selected by default to display the labels is now the language that Trifid selected for the request, when it is in `languages`, instead of always `en`.
