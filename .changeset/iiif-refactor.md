---
"@zazuko/trifid-plugin-iiif": minor
---

Fix and refactor the IIIF plugin.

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
