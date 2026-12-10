# IIIF plugin for Trifid

> [!IMPORTANT]
> This plugin is not used anymore and some things might be broken.
> If you have a specific use case for this plugin, please open an issue.

A trifid plugin to provide data about image and audio/visual files.

It provides data using the [schema](https://iiif.io/api/presentation/3/context.json) defined by the [International Image Interoperability Framework](https://iiif.io)

## Installation

To install the plugin, run:

```sh
npm install @zazuko/trifid-plugin-iiif
```

## Configuration

This is how you can configure the plugin:

```yaml
plugins:
  # […] your other plugins
  iiif:
    module: "@zazuko/trifid-plugin-iiif"
    paths:
      - "/data/*"
    config:
      uriPrefix: https://website
      endpointUrl: https://website/query
      endpointUser: optional
      endpointPassword: optional
```

The options are:

- `endpointUrl` (required): URL of the SPARQL endpoint to fetch the data from.
- `endpointUser`: user to connect to the SPARQL endpoint.
- `endpointPassword`: password to connect to the SPARQL endpoint.
- `uriPrefix`: prefix to build the URI of the resource from the path of the request.

The plugin only answers on the configured `paths`, which are [Fastify routes](https://fastify.dev/docs/latest/Reference/Routes/#url-building) (wildcards like `/data/*` are supported).
By default, the plugin is mounted on `/iiif/` and accepts `GET` requests.

With `uriPrefix`, the URI of the resource is the `uriPrefix` followed by the path of the request.
With the configuration above, http://localhost:8080/data/1 will use the URI <https://website/data/1> to fetch all the related data from the https://website/query SPARQL endpoint.

If no `uriPrefix` is given, the plugin uses the value of the `uri` query parameter as the URI of the resource.
For example, with `paths: [/iiif/]` and no `uriPrefix`, http://localhost:8080/iiif/?uri=https://website/data/1 will use the URI <https://website/data/1>.

The resource must have the `http://iiif.io/api/presentation/3#Manifest` type; the response is then the manifest, as JSON-LD.
Otherwise, or if there is no URI to look up (no `uriPrefix` and no `uri` query parameter), the response is a `404`.
