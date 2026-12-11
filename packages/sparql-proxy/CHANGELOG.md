# @zazuko/trifid-plugin-sparql-proxy

## 3.3.0

### Minor Changes

- 3a4ebf3: Remove the experimental `TRIFID_ENGINE_MODE` environment variable.
  
  With `TRIFID_ENGINE_MODE=qlever`, the proxy replaced the `Accept` header of every query that did not ask for JSON results with `text/turtle`, for QLever versions that failed on other formats.
  The proxy no longer replaces the `Accept` header of the client: it sends it to the endpoint, or `application/sparql-results+json` when the client sends none, unless a `format` query parameter selects another one.
  The entity renderer no longer needs it, as it asks for `application/n-triples, text/turtle;q=0.9`, and current QLever versions answer an unsupported format with Turtle instead of failing.

### Patch Changes

- d7d6f43: Abort the SPARQL queries of a request when the client goes away, so that the endpoint does not keep running them.
  
  - The SPARQL proxy aborts the proxied query, without logging an error.
  - The entity renderer aborts its queries (the existence check, the redirect, the description, the queries of a collection page, the named graphs and the labels).
  - When a label query fails or times out, the label loader now also aborts the queries already running, instead of only dropping the ones that had not started yet. The page is still rendered with the labels fetched so far.
- 74187e4: The redirects that add or remove the trailing slash of the page always lead to a path on the instance.
  A forged `Host` or `X-Forwarded-Host` header could make the `Location` start with `//`, which browsers follow to another site.
- 4bf243f: Only pass on the `Content-Type` of the endpoint for SPARQL results, RDF and plain text, and send the responses with an `X-Content-Type-Options: nosniff` header.
  Any other type, such as the `text/html` of an error page, is now sent as `text/plain`, with its `charset`, so that a browser never runs a page of the endpoint, which may contain a part of the query, from the origin of the instance.
  A response without a `Content-Type` is sent as `text/plain` too.
- c1990fb: A query parameter given more than once uses its first value.
  A repeated `endpoint` parameter (`?endpoint=a&endpoint=b`) failed with a `500 Internal Server Error`, and a repeated `query` parameter was sent to the endpoint as the values joined with a comma.
  A `format` parameter that is not one of the configured `formats`, such as `?format=constructor`, is ignored, and the `Accept` header of the client is used.
- Updated dependencies:
  - trifid-core@6.4.0

## 3.2.0

### Minor Changes

- 3be8889: The `default` entry of `endpoints` now supports `datasetBaseUrl`, `rewrite` and `allowRewriteToggle`, like the other endpoints.
  Before, these values were ignored for the default endpoint, which always used the top-level values.
  If they are not set, the top-level values are still used.

### Patch Changes

- e382b5e: Fix the lifetime of the `i18n` and `endpointName` cookies: they now expire after a month, as intended.
  Their `maxAge` was given in milliseconds instead of seconds, so they were kept for about 82 years (or the maximum the browser allows).
- 27c4fd1: Use the `getRequestUrl` helper and the improved types of `trifid-core`, instead of local casts.
- aeb8438: Fix the configuration of multiple endpoints: the URL of the `default` endpoint is now read from `endpoints.default.url`.
  Before, the plugin failed to start with `Missing endpoints.default.url parameter` unless the same URL was also set in `endpointUrl`.
- 236062f: Split the plugin into modules (configuration, endpoints, service description and query), with unit tests.
  
  This also fixes a bug: the default configuration was shared between instances, so an instance configured with `username` and `password` could send its `Authorization` header to the endpoint of another instance in the same process.
- 35a0c21: Fix the rewriting of the results:
  
  - A non-ASCII character that the endpoint sent across two chunks was corrupted (for example `"Zürich"` became `"Z��rich"`).
  - The end of the response was processed as a regular expression, so characters like `.` in the dataset base URL matched any character.
  - The results are now streamed: only the last characters of each chunk, which could start an IRI to rewrite, are held back. Before, everything after the last rewritten IRI was held back until the end of the response.
- c2cb1fc: Answer with a 400 error, instead of a 500 error, when a request asks for rewriting with `rewrite=true` but no `datasetBaseUrl` is configured for the endpoint.
- 82c2851: Keep the query string when redirecting `/query/` to `/query`, so that the query and the selected endpoint are not lost.
  Requests other than `GET` are now redirected with a 307 status code, so that clients send the same method and body again.
- 7d2b1f2: An unknown endpoint name is no longer saved in the `endpointName` cookie.
  Before, a single request with a wrong `endpoint` query parameter made every following request of that browser fail with a 404 error.
  An unknown endpoint name found in the cookie, for example after removing that endpoint from the configuration, is now ignored and the cookie is cleared.
- Updated dependencies:
  - trifid-core@6.3.0

## 3.1.0

### Minor Changes

- ae47ffc: Take the subpath configured with `server.subpath` into account when rewriting
  IRIs, so that query results point at the subpath the instance is served under
  instead of the root of the domain.
  
  Without this, an instance served under `/SUBPATH` with rewriting enabled would
  return `https://example.com/path/resource` instead of
  `https://example.com/SUBPATH/path/resource`, and the resulting IRIs would
  not be dereferenceable.
  
  This applies to the default endpoint, to the additional endpoints, and to the
  per-request `rewrite` query parameter.
  
  Nothing changes for instances that do not configure a subpath.

### Patch Changes

- Updated dependencies [ae47ffc]
- Updated dependencies [e83a5ba]
  - trifid-core@6.1.0

## 3.0.1

### Patch Changes

- 967c329: Update `@zazuko/env-node` to `^3.1.0`.
- Updated dependencies [967c329]
  - trifid-core@6.0.2

## 3.0.0

### Major Changes

- 3c9ceba: Convert the whole codebase into TypeScript.

  This is is marked as a major change, as some imports may need to be updated.

### Patch Changes

- Updated dependencies [3c9ceba]
- Updated dependencies [51ea8bc]
  - trifid-core@6.0.0

## 2.9.1

### Patch Changes

- c41beea: Lower the OpenTelemetry cardinality

## 2.9.0

### Minor Changes

- c1b8591: Export `sparql_queries_total` OpenTelemetry metric

### Patch Changes

- Updated dependencies [c1b8591]
- Updated dependencies [e124f78]
  - trifid-core@5.3.0

## 2.8.0

### Minor Changes

- 7d2ac00: Forward the SPARQL queries in the OpenTelemetry traces

## 2.7.0

### Minor Changes

- a421a32: Add support for `headers` option, to allow sending custom headers to the endpoint

### Patch Changes

- Updated dependencies [98fee3a]
  - trifid-core@5.1.2

## 2.6.2

### Patch Changes

- 23bd23e: A simple tweak so that we can have the sparql-proxy running on top of a QLever endpoint

## 2.6.1

### Patch Changes

- 7e61d2a: Check if a URL is valid, during the replacement of the default endpoint

## 2.6.0

### Minor Changes

- d3bc56f: Add support for multiple endpoints

## 2.5.2

### Patch Changes

- 3b59e77: Export types
- f0e3b13: Fix and improve types references

## 2.5.1

### Patch Changes

- 724f2ed: Fix `requestPort` value, to handle `null` cases and simplify the logic

## 2.5.0

### Minor Changes

- 007e201: Upgrade Fastify to v5.

### Patch Changes

- 080f5d8: Harmonize author and keywords fields
- a97a6a0: Use Apache 2.0 license
- Updated dependencies [080f5d8]
- Updated dependencies [a97a6a0]
- Updated dependencies [007e201]
  - trifid-core@5.1.0

## 2.4.4

### Patch Changes

- c5ef560: Fixes Service Description to only respond to requests without **any** query strings, as it is required by the [spec](https://www.w3.org/TR/2013/REC-sparql11-service-description-20130321/#accessing).

## 2.4.3

### Patch Changes

- 79a91eb: Fix issues in case of DestroyableTransform

## 2.4.2

### Patch Changes

- a257043: Enable stream support back

## 2.4.1

### Patch Changes

- b986500: Include missing `lib` directory

## 2.4.0

### Minor Changes

- 7729ed7: Serve a [SPARQL 1.1 Service Description](https://www.w3.org/TR/sparql11-service-description/), proxied from the original server (fixes #461)

### Patch Changes

- 1cafa55: Return `reply` in the `routeHandler`, in order to be compatible with the support for compression.
- Updated dependencies [1cafa55]
- Updated dependencies [1cafa55]
  - trifid-core@5.0.0

## 2.3.0

### Minor Changes

- 7ab85d4: It is now possible to configure the log level of the queries by using the `queryLogLevel` configuration option.

## 2.2.0

### Minor Changes

- f0452b1: Returns `Server-Timing` as response header containing the duration of the request to the configured endpoint.

### Patch Changes

- Updated dependencies [b03bdb5]
- Updated dependencies [eff233a]
  - trifid-core@4.0.7

## 2.1.0

### Minor Changes

- b499b50: Add a `formats` configuration field, to manually configure the list of allowed formats that can be provided as query parameter. The SPARQL endpoint will need to support the specified formats.

### Patch Changes

- Updated dependencies [009d545]
  - trifid-core@4.0.5

## 2.0.1

### Patch Changes

- 2553ece: Fix an issue with the rewrite query parameter, where it was assuming that undefined value was equal to 'true'
- Updated dependencies [e8faa76]
  - trifid-core@4.0.0

## 2.0.0

### Major Changes

- b38cbc5: The plugin is now using the new Trifid factory, which is a breaking change.
- 4b515f8: Use 'plugins' instead of 'middlewares'
- b38cbc5: The plugin was completely restructured to remove extra complexity.

### Patch Changes

- 538a959: Upgrade proxy-agent to 6.4.0
- Updated dependencies [a454dbb]
- Updated dependencies [3ab5eb3]
- Updated dependencies [69d6ad0]
- Updated dependencies [849fa3d]
- Updated dependencies [4b515f8]
- Updated dependencies [849fa3d]
- Updated dependencies [d9963cd]
- Updated dependencies [1dd9ae7]
  - trifid-core@3.0.0

## 1.2.0

### Minor Changes

- 5d9df9f: Add support for `HTTP_PROXY`, `HTTPS_PROXY` and `NO_PROXY` environment variables with the new configuration property `enableProxy` set to `true` (close #174)

## 1.1.1

### Patch Changes

- 141786b: Upgrade dependencies
