---
'trifid-core': minor
---

Configure the languages of the instance with `globals.languages`: `supported`, the languages that the `lang` query parameter can select (`en`, `fr`, `de` and `it` by default), and `default`, the language of the requests that ask for none of them (the first supported language by default).

Without a `lang` query parameter or an `i18n` cookie, the language is now the best supported language of the `Accept-Language` header of the browser, before the default language.
The HTML responses have a `Vary: Accept-Language` header, so that a cache keeps a page for each language.
A cookie with an unsupported language is ignored, and the languages are matched whatever their case.

The session gives `supportedLanguages`, and `languageSource`, which says where the language comes from: `query`, `cookie`, `header` or `default`.
