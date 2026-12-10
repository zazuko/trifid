---
"trifid-core": minor
---

Improve the types for plugins:

- `query` now has a result type that depends on its options: `boolean` with `ask: true`, the result rows (`QueryResultRow[]`) with `select: true`, and the response stream with its content type (`QueryResult`) otherwise. Code that assigned its own function to a `TrifidQuery` may need a cast.
- `request.cookies`, `reply.setCookie()` and `request.accepts()` are now typed in every package that imports `trifid-core`, without casts.
- New `getRequestUrl(request)` helper, that returns the full URL of a request (protocol, host, port, path and query string).
- `QueryOptions`, `QueryResult`, `QueryResultRow`, `RewriteResponseOptions` and `AnyQueryResult` are now exported. `TrifidQueryOptions` extends `QueryOptions`, instead of repeating it.
- `RequestWithSession` and `TrifidServer` are deprecated: use `FastifyRequest` and `FastifyInstance`, which now have the `session` and the `locals`.
- `createPluginArgument` (from `trifid-core/test`) accepts any `query` function that resolves to a query result.
