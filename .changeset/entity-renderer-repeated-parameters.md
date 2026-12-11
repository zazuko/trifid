---
'@zazuko/trifid-entity-renderer': patch
---

A query parameter given more than once, such as `?lang=en&lang=fr` or `?endpoint=a&endpoint=b`, no longer fails with a `500 Internal Server Error`: its first value is used.
An invalid `maxLevel` query parameter (not a number from 1 to 999) is ignored, instead of removing the depth limit.
A `format` query parameter that is not one of the listed values, such as `?format=constructor`, is ignored, and the `Accept` header is used.
