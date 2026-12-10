---
"trifid-core": minor
---

Add test helpers for plugins, exported as `trifid-core/test`: `startTestInstance`, `startFakeSparqlEndpoint`, `createPluginArgument`, `createFakeLogger`, `fetchText` and `assertRejection`.
They are documented in the README of `trifid-core`.

`assertRejection` now also accepts the expected error message, as a string or a regular expression.
