---
"@zazuko/trifid-entity-renderer": patch
---

Fix the rendering options related to labels:

- `labelProperties` can now be configured as a list of IRIs; before, a configured value made the labels disappear. `simplifiedMode` hides the configured label properties.
- The `lang` query parameter is now followed by the configured `preferredLanguages`, instead of the default ones.
- A configured `highlightLanguage` is no longer replaced by the language of the session.
