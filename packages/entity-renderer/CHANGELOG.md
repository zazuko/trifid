# @zazuko/trifid-renderer-entity

## 2.2.0

### Minor Changes

- b3a2812: Upgrade `@zazuko/rdf-entity-webcomponent` to 0.8.0, and expose its new options to render literals as Markdown, HTML or XML: `renderMarkdown`, `markdownDatatypes`, `markdownProperties` and `markdownFeatures`, and the same options for `html` and `xml`.
  The rendering of each format is disabled by default, and the other defaults are the ones of the web component.
  The options are documented in the README of the plugin.

### Patch Changes

- 61fbea3: The default value of `ignorePaths` now includes the subpath: with `server.subpath: /SUBPATH`, it is `["/SUBPATH/query"]` instead of `["/query"]`, which never matched.
- bc0b33c: Fix the rendering options related to labels:
  
  - `labelProperties` can now be configured as a list of IRIs; before, a configured value made the labels disappear. `simplifiedMode` hides the configured label properties.
  - The `lang` query parameter is now followed by the configured `preferredLanguages`, instead of the default ones.
  - A configured `highlightLanguage` is no longer replaced by the language of the session.
- 74898dd: Support the `propertyOrder` option of the web component, to display some properties first, given as IRIs or prefixed names (such as `schema:name`).
  Before, setting it made the rendering of every entity fail.
- 27c4fd1: Use the `getRequestUrl` helper and the improved types of `trifid-core`, instead of local casts.
- Updated dependencies:
  - trifid-core@6.3.0

## 2.1.1

### Patch Changes

- a7b8f43: Upgrade `p-queue`, which schedules the label loader queries, from 9.3.5 to
  10.0.0.
  
  The label loader keeps behaving the same, but `p-queue` now validates its
  options more strictly: `labelLoader.concurrency` must be a whole number, and
  `labelLoader.timeout` cannot exceed `2147483647` milliseconds. A configuration
  outside of these bounds used to be accepted and now makes the label loader
  throw.
- Updated dependencies [7407730]
- Updated dependencies [5842852]
- Updated dependencies [88ad169]
  - trifid-core@6.2.0

## 2.1.0

### Minor Changes

- cd25a42: Bound the number of terms the label loader fetches labels for, through the new
  `labelLoader.maxTerms` option (`1000` by default, `0` to disable the limit).
  
  Labels are fetched in chunks, and the number of chunks was not bounded. An
  entity describing a very large graph could therefore queue thousands of queries
  against the SPARQL endpoint to render a single page: a resource resolving to
  129'000 unlabelled IRIs queued more than 4'000 label queries, which kept hitting
  the endpoint even after the request had already failed.
  
  The terms are now capped, and the chunks that have not started yet are dropped
  as soon as one of them fails, so a slow endpoint is no longer flooded with the
  remaining queries. The chunks that did succeed are still used, instead of the
  whole render failing.
  
  When the limit is reached, a warning is logged and the remaining terms are
  rendered with their IRI instead of a label.
- cd25a42: Make the predicates the label loader looks for configurable through the
  `labelLoader.predicates` option.
  
  Labels were only ever looked for under `schema:name`, which does not fit
  instances that model them differently. The predicates can now be configured, and
  are used both to decide which terms are still missing a label and to fetch them:
  
  ```yaml
  labelLoader:
    predicates:
      - http://xmlns.com/foaf/0.1/name
      - http://www.w3.org/2004/02/skos/core#prefLabel
      - http://schema.org/name
      - http://www.w3.org/2000/01/rdf-schema#label
  ```
  
  The default query now selects the labels through a `{{predicates}}` placeholder,
  so configuring the predicates is enough and the query does not have to be
  replaced as well. Custom queries can use the same placeholder.
  
  The default is `schema:name`, and the default query is equivalent to the
  previous one, so instances that do not configure anything keep fetching labels
  exactly as before.
- ab0eea3: Make the query used by the label loader configurable through the
  `labelLoader.labelQuery` option.
  
  The label loader used a hardcoded query fetching labels from `schema:name`,
  which does not fit instances that model their labels differently. The query can
  now be replaced:
  
  ```yaml
  labelLoader:
    chunkSize: 30
    labelQuery: |
      PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
  
      CONSTRUCT {
        ?uri rdfs:label ?label .
      } WHERE {
        GRAPH ?g {
          ?uri rdfs:label ?label
          VALUES ?uri { {{iris}} }
        }
      }
  ```
  
  The `{{iris}}` placeholder is replaced by the IRIs of the current chunk, as a
  space separated list of `<...>` terms.
  
  The default query is unchanged, so instances that do not configure it keep
  fetching labels exactly as before.
- ae47ffc: Take the subpath configured with `server.subpath` into account when mapping a
  request to a dataset IRI, and when rewriting the IRIs of the response.
  
  A request for `https://example.com/SUBPATH/path/resource` now resolves the
  IRI `http://example.org/path/resource`, and the rendered entity links back to
  the subpath-prefixed URLs.
  
  Nothing changes for instances that do not configure a subpath.

### Patch Changes

- Updated dependencies [ae47ffc]
- Updated dependencies [e83a5ba]
  - trifid-core@6.1.0

## 2.0.0

### Major Changes

- 3c9ceba: Convert the whole codebase into TypeScript.

  This is is marked as a major change, as some imports may need to be updated.

- 51ea8bc: New design ; this updates some styles and elements. For people that were doing some customizations, it may be a breaking change.

### Patch Changes

- Updated dependencies [3c9ceba]
- Updated dependencies [51ea8bc]
  - trifid-core@6.0.0

## 1.7.0

### Minor Changes

- dfb29d8: Make `Accept` headers configurable for DESCRIBE queries

## 1.6.1

### Patch Changes

- c41beea: Lower the OpenTelemetry cardinality

## 1.6.0

### Minor Changes

- 06bd35b: Export `sparql_entities_dereferenced_total` and `sparql_entities_redirected_total` metrics using OpenTelemetry

### Patch Changes

- Updated dependencies [c1b8591]
- Updated dependencies [e124f78]
  - trifid-core@5.3.0

## 1.5.3

### Patch Changes

- a190193: Allow empty `datasetBaseUrl` configuration value

## 1.5.2

### Patch Changes

- c7bb52d: Fix handling of schema:URL that is not a xsd:anyURL

## 1.5.1

### Patch Changes

- e2e27b3: Add missing `lib` directory

## 1.5.0

### Minor Changes

- b53af4e: Add `allowEndpointSwitch` configuration option in order to allow the use of another whitelisted endpoint by the sparql-proxy plugin.
- 0056079: Add support for multiple `datasetBaseUrl`

## 1.4.1

### Patch Changes

- 724f2ed: Fix `requestPort` value, to handle `null` cases and simplify the logic

## 1.4.0

### Minor Changes

- 007e201: Upgrade Fastify to v5.

### Patch Changes

- 080f5d8: Harmonize author and keywords fields
- a97a6a0: Use Apache 2.0 license
- Updated dependencies [080f5d8]
- Updated dependencies [a97a6a0]
- Updated dependencies [007e201]
  - trifid-core@5.1.0

## 1.3.0

### Minor Changes

- c1295d5: Expose `jsonld` string to the view, so that some complex logic could be done on top of it if needed.

## 1.2.2

### Patch Changes

- 972e454: If `enableSchemaUrlRedirect` configuration option is set to `true`, the plugin is performing a redirect if the URI contains a `schema:URL` predicate pointing to a resource of type `xsd:anyURI` (already in place).

  The user can now disable this behavior by either:

  - setting the `disableSchemaUrlRedirect` query parameter to `true`
  - setting the `x-disable-schema-url-redirect` header to `true`

## 1.2.1

### Patch Changes

- 1cafa55: Return `reply` in the `routeHandler`, in order to be compatible with the support for compression.
- Updated dependencies [1cafa55]
- Updated dependencies [1cafa55]
  - trifid-core@5.0.0

## 1.2.0

### Minor Changes

- 2215e87: Add `enableSchemaUrlRedirect` configuration option (experimental).

## 1.1.1

### Patch Changes

- 7442b22: Bump `@zazuko/env` from 2.1.1 to 2.2.0
- Updated dependencies [2346a1c]
  - trifid-core@4.0.6

## 1.1.0

### Minor Changes

- c2f1e8a: Add `additionalRewrites` configuration option in order to add more rewriting rules.

## 1.0.5

### Patch Changes

- 10a5f08: Uses `mimeparse` module to support complex Accept headers

## 1.0.4

### Patch Changes

- 8345cab: Upgrade `@zazuko/env` to 2.1.0
- 2c15b93: Add support for complex Accept headers for content negociation.
- Updated dependencies [009d545]
  - trifid-core@4.0.5

## 1.0.3

### Patch Changes

- 04c75de: Try to get quads from the store, in order to get the graph name.

## 1.0.2

### Patch Changes

- 854eddf: Send `i18n` cookie to requests made to the SPARQL endpoint to avoid languages issues.
- Updated dependencies [3f2271d]
  - trifid-core@4.0.2

## 1.0.1

### Patch Changes

- e8faa76: Internally use the new `render` function, that takes the `request` as first argument.
- Updated dependencies [e8faa76]
  - trifid-core@4.0.0

## 1.0.0

### Major Changes

- 81c27c0: The plugin is now using the new Trifid factory, which is a breaking change.
- 4b515f8: Use 'plugins' instead of 'middlewares'

### Minor Changes

- 757621f: Remove the use of hijackresponse
- deef1a8: Add support for redirects.
- 8337a36: Support for multiple serializations

### Patch Changes

- Updated dependencies [a454dbb]
- Updated dependencies [3ab5eb3]
- Updated dependencies [69d6ad0]
- Updated dependencies [849fa3d]
- Updated dependencies [4b515f8]
- Updated dependencies [849fa3d]
- Updated dependencies [d9963cd]
- Updated dependencies [1dd9ae7]
  - trifid-core@3.0.0

## 0.6.3

### Patch Changes

- 3131369: Remove `Content-Disposition` header from response from the SPARQL endpoint.
  This header was triggering the download of the response as a file instead of displaying it in the browser.
  This was affecting Blazegraph and RDF4J as reported by some users.

  Thanks to @Tomvbe for providing the fix.

## 0.6.2

### Patch Changes

- c0576e5: Fix issue where graph name label was not shown if it is not a known prefix (closes #213)

## 0.6.1

### Patch Changes

- fae8107: Use map instead of forEach in label loader.
- 56e7977: Upgrade dependencies, update example and improve tests.
- Updated dependencies [371f4f8]
  - trifid-core@2.7.1

## 0.6.0

### Minor Changes

- 8b9d0dd: Replace the use of `rdf-ext` with `@zazuko/env`

## 0.5.1

### Patch Changes

- c283b93: Include env.js file in the package

## 0.5.0

### Minor Changes

- 9e2019c: Improve the default header

### Patch Changes

- 3a13457: Upgrade @zazuko/rdf-entity-webcomponent to 0.7.7
- 1937f67: Use @zazuko/env and upgrade dependencies
- Updated dependencies [cb227a3]
- Updated dependencies [141786b]
  - trifid-core@2.6.3

## 0.4.18

### Patch Changes

- 4a4e624: Import trifid-entity-renderer into trifid mono-repo.
- ed223f3: Format code
- 56144fd: Fix SPARQL query for label loader (#149)

## 0.4.17

### Patch Changes

- 17305c5: Rename package to @zazuko/trifid-entity-renderer.

## 0.4.16

### Patch Changes

- 949ac41: Remove duplicates values in HTML render
