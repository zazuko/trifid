# @zazuko/trifid-plugin-iiif

## 2.1.0

### Minor Changes

- 069e6f1: Fix and refactor the IIIF plugin.
  
  Fixes:
  
  - It found no manifest data: its queries used the `https` namespace of ActivityStreams and the `http` namespace of schema.org, while the IIIF context uses the opposite.
  - The `uri` query parameter was put in the queries without being checked, which allowed SPARQL injection: IRIs that cannot be put in a query now give a `404`.
  - An error of the endpoint while reading a manifest stopped the whole process; it now gives a `500`.
  - A manifest without canvases sent an invalid empty `DESCRIBE` query.
  
  Changes:
  
  - The plugin queries the `default` endpoint of `globals.endpoints` by default, or the one named by the new `endpoint` option, with cancellation when the client goes away. `endpointUrl`, `endpointUser` and `endpointPassword` still select an endpoint by URL.
  - `height`, `width` and `duration` are JSON numbers, and the manifest is sent with the IIIF content type: `application/ld+json;profile="http://iiif.io/api/presentation/3/context.json"`.
  - The `dcterms:type`, `exif:height` and `exif:width` of an image service are optional.
  - `preloadDocument` is exported, to give the plugin the JSON-LD contexts it would otherwise fetch.
  - The `examples` directory has a dummy manifest, and an instance to try it with `pnpm run example`.

### Patch Changes

- bd5b974: `trifid-core` is now a dependency of the plugin, instead of a development dependency: the plugin uses helpers of `trifid-core` when it runs, such as `getRequestSignal`, which only exist in recent versions.
  The installed version of `trifid-core` therefore matches the one the plugin needs.
- Updated dependencies:
  - trifid-core@6.4.0

## 2.0.3

### Patch Changes

- 27c4fd1: Use the `getRequestUrl` helper and the improved types of `trifid-core`, instead of local casts.

## 2.0.2

### Patch Changes

- 88ad169: Upgrade dependencies:
  
  - `trifid-core`: `@fastify/compress` to 9.3.1, `@fontsource/playfair-display` and `@fontsource/roboto` to 5.3.1
  - `@zazuko/trifid-plugin-ckan`: `xmlbuilder2` to 4.1.0
  - `@zazuko/trifid-plugin-iiif`: `through2` to 5.0.13

## 2.0.1

### Patch Changes

- 967c329: Update dependencies: `through2` to `^5.0.11` and `@tpluscode/rdf-string` to `^1.3.4`.
  
  The `through2` major bump is an internal implementation detail — only `through2.obj()`
  is used, its signature is unchanged, and the new major adds no engine constraint.

## 2.0.0

### Major Changes

- 3c9ceba: Convert the whole codebase into TypeScript.

  This is is marked as a major change, as some imports may need to be updated.

## 1.1.1

### Patch Changes

- 724f2ed: Fix `requestPort` value, to handle `null` cases and simplify the logic

## 1.1.0

### Minor Changes

- 007e201: Upgrade Fastify to v5.

### Patch Changes

- 080f5d8: Harmonize author and keywords fields
- a97a6a0: Use Apache 2.0 license

## 1.0.4

### Patch Changes

- 1cafa55: Return `reply` in the `routeHandler`, in order to be compatible with the support for compression.

## 1.0.3

### Patch Changes

- 7442b22: Bump `@zazuko/env` from 2.1.1 to 2.2.0

## 1.0.2

### Patch Changes

- ffe692c: Upgrade `@tpluscode/rdf-string` from 1.1.3 to 1.2.1
- 009d545: Upgrade `sparql-http-client` to v3.0.0
- 3e60879: Use `@zazuko/env` instead of `rdf-ext`

## 1.0.1

### Patch Changes

- 2bfe266: Remove `@rdfjs/express-handler` dependency

## 1.0.0

### Major Changes

- 4b515f8: Use 'plugins' instead of 'middlewares'

### Minor Changes

- ed78cc9: The plugin is now using the new Trifid factory, which is a breaking change.
