---
'@zazuko/trifid-entity-renderer': minor
---

The language selected by the user, with the `lang` query parameter, the `i18n` cookie or the `Accept-Language` header of the browser, now wins over the configured `highlightLanguage` for the labels.
The configured `highlightLanguage` replaces the default language of the instance.
