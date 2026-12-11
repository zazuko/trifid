---
"trifid-core": minor
---

The `query` function given to plugins accepts a `signal` option, to abort a query.

The new `getRequestSignal(request)` helper gives a signal that aborts when the client goes away before the response is complete.
Give it to `query`, so that the endpoint stops running a query whose result nobody will read.
An aborted query rejects with an `AbortError`, or its response stream fails with it.

Prefer it to Fastify's `request.signal`, which aborts as soon as the body of a `POST` request has been read, while the client is still waiting for the response.

An error of the endpoint response, such as an aborted query, now also reaches the stream returned for a `CONSTRUCT` or `DESCRIBE` query when `rewriteResponse` is used: the stream used to stay open instead.

The requests recorded by the fake SPARQL endpoint of `trifid-core/test` have a `signal`, which aborts when the client goes away before the response is complete.
