---
"trifid-plugin-spex": patch
---

Serve the SPEX bundle (`spex.umd.cjs`) as `text/javascript`, instead of `application/node`: browsers refused to run it when the response had the `X-Content-Type-Options: nosniff` header.
