---
'trifid-plugin-i18n': patch
---

Translate each page in the language of its own request: the `i18n` template helper was registered again by each request, and the template helpers are shared by the whole instance, so that a page could be translated in the language of another request that was handled at the same time.
