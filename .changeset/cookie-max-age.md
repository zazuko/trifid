---
"trifid-core": patch
"@zazuko/trifid-plugin-sparql-proxy": patch
---

Fix the lifetime of the `i18n` and `endpointName` cookies: they now expire after a month, as intended.
Their `maxAge` was given in milliseconds instead of seconds, so they were kept for about 82 years (or the maximum the browser allows).
