---
'trifid-core': patch
---

`getRequestUrl` now checks the protocol and the host it reads from the request.
They come from the `X-Forwarded-Proto`, `X-Forwarded-Host` and `Host` headers, which any client can set: a forged header gave URLs such as `javascript:…` or `http://x//evil.com/…`, which could end up in links and redirects.

- The protocol must be `http` or `https`, whatever its case; otherwise the protocol of the connection is used.
- The host must be a DNS name, an IPv4 address or an IPv6 address in brackets, with an optional port; otherwise the `Host` header is used if it is valid, or else the address and the port the request came in on.

Requests from a well-behaved reverse proxy get the same URLs as before.
