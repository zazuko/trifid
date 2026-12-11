---
'trifid-core': minor
---

Give plugins `getInstanceUrl`, and export the `isSafeIri` helper, to query an endpoint safely.

- `getInstanceUrl()`, given to plugins, gives the URL of the instance with its subpath (such as `http://0.0.0.0:8080/`), from the listener configuration and the port the instance listens on. Resolve relative endpoint URLs against it, as `query` does, rather than against the URL of the request, whose host comes from the `Host` or `X-Forwarded-Host` header.
- `isSafeIri(value)` tells whether a value is an absolute IRI without any of the characters that could end it and change a SPARQL query (`<`, `>`, `"`, `{`, `}`, `|`, `^`, `` ` ``, `\`, a space or a control character). Check the IRIs that come from a request with it, before putting them in a query.

`createPluginArgument` of `trifid-core/test` gives a `getInstanceUrl` that returns `http://localhost/`, under the subpath.
