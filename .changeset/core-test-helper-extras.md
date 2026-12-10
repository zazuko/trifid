---
"trifid-core": minor
---

Test helpers (`trifid-core/test`): the responses now have the `setCookies` (one per cookie), and `fetchText` and `instance.fetch` accept a `host` option, to send a custom `Host` header, which `fetch` does not allow.
