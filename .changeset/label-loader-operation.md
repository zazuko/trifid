---
"@zazuko/trifid-entity-renderer": minor
---

Add the `labelLoader.operation` option, to send the label queries with `POST` (`postUrlencoded` or `postDirect`), so that the IRIs of large chunks are not put in the URL.
By default, the label queries are sent as the endpoint is configured to (`get` unless configured otherwise).
