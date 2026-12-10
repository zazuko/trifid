---
"trifid-plugin-spex": patch
---

Resolve a relative endpoint URL for each request.
Before, the URL resolved for the first request was kept for all the following ones, even when the instance was reached with another host name.
