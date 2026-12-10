---
"@zazuko/trifid-plugin-sparql-proxy": patch
---

Keep the query string when redirecting `/query/` to `/query`, so that the query and the selected endpoint are not lost.
Requests other than `GET` are now redirected with a 307 status code, so that clients send the same method and body again.
