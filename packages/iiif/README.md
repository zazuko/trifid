# IIIF plugin for Trifid

A Trifid plugin that gives [IIIF Presentation 3](https://iiif.io/api/presentation/3.0/) manifests, for images and audio/visual files, from their description in a SPARQL endpoint.

It reads the manifest as RDF, with the vocabulary of the [IIIF context](https://iiif.io/api/presentation/3/context.json), and gives it as JSON-LD framed with that context, the format IIIF viewers read.
The [`examples`](./examples) directory has a dummy manifest, the manifest the plugin gives for it, and an instance to try it.

## Installation

To install the plugin, run:

```sh
npm install @zazuko/trifid-plugin-iiif
```

## Configuration

This is how you can configure the plugin:

```yaml
globals:
  endpoints:
    default:
      url: https://website/query

plugins:
  # […] your other plugins
  iiif:
    module: "@zazuko/trifid-plugin-iiif"
    paths:
      - "/data/*"
    config:
      uriPrefix: https://website
```

The options are:

- `endpoint`: the name of the SPARQL endpoint of `globals.endpoints` to read the manifests from, `default` by default.
- `endpointUrl`: the URL of a SPARQL endpoint to read the manifests from, instead of an endpoint of `globals.endpoints`.
  - `endpointUser`: the user to connect to it.
  - `endpointPassword`: the password to connect to it.
- `uriPrefix`: the prefix to build the IRI of the manifest from the path of the request.

The instance doesn't start without an endpoint: either `endpointUrl`, or an endpoint of `globals.endpoints` with the name of `endpoint`.
The queries are sent with `POST`, and the `CONSTRUCT` and `DESCRIBE` queries ask for `application/n-triples, text/turtle;q=0.9`.

The plugin only answers on the configured `paths`, which are [Fastify routes](https://fastify.dev/docs/latest/Reference/Routes/#url-building) (wildcards like `/data/*` are supported).
By default, the plugin is mounted on `/iiif/` and accepts `GET` requests.

With `uriPrefix`, the IRI of the manifest is the `uriPrefix` followed by the path of the request.
With the configuration above, http://localhost:8080/data/1 gives the manifest <https://website/data/1>.
The path includes the subpath of the instance: with `server.subpath: /SUBPATH`, http://localhost:8080/SUBPATH/data/1 gives the manifest <https://website/SUBPATH/data/1>.

Without `uriPrefix`, the IRI of the manifest is the value of the `uri` query parameter.
For example, with `paths: [/iiif/]`, http://localhost:8080/iiif/?uri=https://website/data/1 gives the manifest <https://website/data/1>.

## Responses

The resource must have the `http://iiif.io/api/presentation/3#Manifest` type.
The response is then the manifest, with the `application/ld+json;profile="http://iiif.io/api/presentation/3/context.json"` content type.

The response is a `404` when the resource is not a manifest, when there is no IRI (no `uriPrefix` and no `uri` query parameter), or when the IRI cannot be put in a SPARQL query (a relative IRI, or one with a space or one of `<>"{}|^`\`).
The response is a `500` when the endpoint fails, when it answers with a content type that the plugin cannot parse, or when the contexts cannot be loaded (see below).

To frame the manifest, the plugin loads the IIIF context and the contexts it references (such as the W3C annotation context) the first time, then keeps them.
To avoid loading them, give them to `preloadDocument(url, document)`, exported by the plugin.

## Data

The plugin reads, from the manifest:

- its canvases, in the order of the `as:items` RDF list of the manifest;
- their annotation pages (`as:OrderedCollectionPage`), in the order of the `as:items` list of each canvas;
- their annotations (`oa:Annotation`), in the order of the `as:items` list of each page;
- the bodies of the annotations (`oa:hasBody`), with their type (`dctypes:StillImage`, `dctypes:MovingImage`, …), and their image service (`schema:potentialAction`, an `iiif_image:ImageService` with a `dcterms:conformsTo` profile, and optional `dcterms:type`, `exif:height` and `exif:width`);

then the description of these resources, with a `DESCRIBE` query.
`height`, `width` and `duration` are given as JSON numbers.
See [the example](./examples) for the shape of the data.

Every level of this structure is required: a canvas is only read with an annotation page, the page with an annotation, and the annotation with a body that has a type.
The image service is optional.
When no canvas of the manifest has a complete structure, the response is still a `200`, with a manifest that only has the context (`{"@context":"http://iiif.io/api/presentation/3/context.json"}`).

The `DESCRIBE` query is only sent for the resources with an IRI and one of these types: `iiif_prezi:Manifest`, `iiif_prezi:Canvas`, `as:OrderedCollectionPage`, `oa:Annotation`, `dctypes:StillImage`, `dctypes:MovingImage` and `dctypes:Sound`.
The other resources, such as the image services, and the blank nodes, only have the properties of the structure above.
