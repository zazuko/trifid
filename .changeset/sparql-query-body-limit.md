---
'trifid-core': patch
---

Apply the `bodyLimit` server option to `application/sparql-query` request bodies, as to the other bodies.
The whole body was read in memory, whatever its size; a larger body is now answered with a 413.
The limit of all request bodies is now 25 MiB by default, instead of Fastify's 1 MiB, so that large SPARQL queries can be sent; it can be changed with `server.options.bodyLimit`.

The body is also decoded as a whole, so that a character split between two chunks of the request is not broken.

Client errors keep their status, with the standard message for it, instead of being answered with a 500: for example a 413 for a body that is too large, or a 400 for a body that cannot be parsed.
Other errors are still answered with a generic 500.
