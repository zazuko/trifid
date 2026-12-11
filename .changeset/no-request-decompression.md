---
'trifid-core': patch
---

Do not decompress the request bodies.
A body sent with `Content-Encoding: gzip`, `deflate` or `br` was decompressed before being read, so that a body of a few kilobytes could inflate to the 25 MiB of the body limit.
Such a body is now read as it is: a compressed JSON body is answered with a 400, for example.
Send the request bodies uncompressed.

The responses are still compressed, as the client accepts.
