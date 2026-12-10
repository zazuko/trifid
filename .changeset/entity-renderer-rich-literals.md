---
"@zazuko/trifid-entity-renderer": minor
---

Upgrade `@zazuko/rdf-entity-webcomponent` to 0.8.0, and expose its new options to render literals as Markdown, HTML or XML: `renderMarkdown`, `markdownDatatypes`, `markdownProperties` and `markdownFeatures`, and the same options for `html` and `xml`.
The rendering of each format is disabled by default, and the other defaults are the ones of the web component.
The options are documented in the README of the plugin.
