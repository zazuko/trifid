---
"trifid-core": patch
---

Resolve relative SPARQL endpoint URLs (like `/query`) against the port the instance actually listens on. With `server.listener.port: 0` (a random port), they were resolved against port `0`, so the queries failed.
An endpoint without a `url` now makes the startup fail with a clear error.
