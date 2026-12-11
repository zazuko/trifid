# trifid-handler-fetch

## 4.1.0

### Minor Changes

- d78c7a1: Stop the queries that time out, or whose client goes away.
  
  Oxigraph runs a query without interruption, so a query that timed out kept running in the worker thread, and all the queries after it timed out as well.
  A running query is now stopped by restarting the worker, which loads the dataset again; a query that waits for its turn is just dropped.
  The queries waiting at that moment, and the queries received while the dataset loads again, get a `503` response with a `Retry-After` header.
  When its client goes away, a running query is only stopped once it has run for 1 second (or `queryTimeout`, if it is shorter), so that a short query does not make the dataset load again: it is left to finish, and its result is dropped.
  
  The worker is also restarted when it stops unexpectedly, instead of answering all the next queries with a `500`.
  It is not restarted when the dataset cannot be loaded.
  
  Add the `queryTimeout` option, to set the time a query has to complete, in milliseconds (`30000` by default).
  
  The worker is listened to once, instead of once per query, which caused a `MaxListenersExceededWarning` with more than 10 concurrent queries.

### Patch Changes

- 7d1bb49: Update dependencies: `oxigraph` to 0.5.14, which fixes the ordering of literals with `ORDER BY`, and casts from strings with surrounding whitespace.
- Updated dependencies:
  - trifid-core@6.4.0

## 4.0.2

### Patch Changes

- 477e590: Fix the `graphName` option: the data is now loaded into that named graph.
  Before, the plugin failed to start when `graphName` was set without `unionDefaultGraph: true`, because the graph name was given to Oxigraph as a string instead of a named node.
- c733eaa: Report the errors that happen while loading the data, and fail at startup right away.
  Before, an error while parsing the data (for example a wrong `contentType`, or relative IRIs without `baseIri`) was not logged, and the startup only failed after waiting for 30 seconds.
- 43c5e8b: Answer a query that cannot be executed (for example because of a syntax error) with a 400 error.
  Before, the error message was sent with a 200 status code.
- 08ae8f7: Detect CONSTRUCT and DESCRIBE queries from their query form, instead of looking for these words anywhere in the query.
  A SELECT or ASK query that contains them, for example in an IRI, a literal or a comment, is no longer answered as a graph.

## 4.0.1

### Patch Changes

- 4c40e5d: Update `uuid` to `^14.0.2`.

## 4.0.0

### Major Changes

- 3c9ceba: Convert the whole codebase into TypeScript.

  This is is marked as a major change, as some imports may need to be updated.

## 3.5.1

### Patch Changes

- c41beea: Lower the OpenTelemetry cardinality

## 3.5.0

### Minor Changes

- c1b8591: Export `sparql_queries_total` OpenTelemetry metric

## 3.4.0

### Minor Changes

- 7d2ac00: Forward the SPARQL queries in the OpenTelemetry traces

## 3.3.4

### Patch Changes

- f0e3b13: Fix and improve types references

## 3.3.3

### Patch Changes

- 080f5d8: Harmonize author and keywords fields
- a97a6a0: Use Apache 2.0 license

## 3.3.2

### Patch Changes

- 7d6a17a: Upgrade Oxigraph to 0.4.0-rc.1.

## 3.3.1

### Patch Changes

- 1cafa55: Return `reply` in the `routeHandler`, in order to be compatible with the support for compression.

## 3.3.0

### Minor Changes

- cb5e6b9: It is now possible to configure the log level of the queries by using the `queryLogLevel` configuration option.

## 3.2.0

### Minor Changes

- 6a4dcfc: Returns `Server-Timing` as response header containing the duration of the request to perform.

## 3.1.0

### Minor Changes

- cba7676: Upgrade `oxigraph` to 0.4.0-alpha.7

## 3.0.0

### Major Changes

- 4b515f8: Use 'plugins' instead of 'middlewares'
- 0eaf2b7: Completely change the way it is working.

  Instead of being an handler that is made to be called only when dereferencing, it is now a Trifid plugin that is exposing a new endpoint `/query` (for example) that can be used to perform SPARQL queries against the dataset.

  This means that it is now possible to perform SPARQL queries against a dataset that is loaded from a URL, which was not possible before.
  This also means that it is possible to use all other Trifid plugins that were only working with a SPARQL endpoint and not with a dataset coming from a simple file.

  Please take a look on how to use it in the documentation here: https://github.com/zazuko/trifid/tree/main/packages/handler-fetch#readme

- 293d7e6: The plugin is now using the new Trifid factory, which is a breaking change.

### Patch Changes

- 69d6ad0: Improve included TypeScript types.
- e65e519: Support `unionDefaultGraph` configuration
