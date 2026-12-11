# trifid-handler-fetch

This Trifid plugin exposes an endpoint where you can perform SPARQL queries against a dataset which is loaded from a URL.

The URL can be a remote resource (`http://` or `https://` URL) or a path to a local file.

At the start of the server, the dataset is loaded from the URL and stored in memory, using [Oxigraph](https://github.com/oxigraph/oxigraph).
The dataset is not updated automatically when the resource changes.
Trifid fails to start if the dataset cannot be loaded within 30 seconds.

## Usage

Add the `trifid-handler-fetch` package to your dependencies:

```sh
npm install trifid-handler-fetch
```

And update the Trifid configuration to something similar as shown in the example below.

## Example

This example config uses [The Big Bang Theory dataset](https://www.npmjs.com/package/tbbt-ld/):

```yaml
plugins:
  # […]
  handler-fetch:
    module: "trifid-handler-fetch"
    paths: /query
    config:
      url: https://raw.githubusercontent.com/zazuko/tbbt-ld/master/dist/tbbt.nt
      contentType: application/n-triples
      baseIri: http://example.com
      graphName: http://example.com/graph
```

By default, the plugin is mounted on `/query` and accepts `GET` and `POST` requests.

## Querying

The SPARQL query is read from:

- the `query` parameter of the query string, for `GET` requests;
- the `query` field of the body (for example with `application/x-www-form-urlencoded`), or else the whole body (for example with `application/sparql-query`), for `POST` requests.

A request without a query gets a `400` response.

The format of the response depends on the query type:

- `SELECT` and `ASK` queries: `application/sparql-results+json`
- `CONSTRUCT` and `DESCRIBE` queries: `application/n-quads`

A query that cannot be executed, for example because of a syntax error, gets a `400` response, with the error message as `text/plain`.

The queries are run one at a time, in the order they came.
If a query does not complete within `queryTimeout` milliseconds (30 seconds by default), the response is a `500` error.
When the client goes away before the response is ready, a query that waits for its turn is dropped, and a running query is stopped once it has run for 1 second (or `queryTimeout`, if it is shorter): a shorter query is left to finish, and its result is dropped.

Stopping a running query restarts the worker thread that holds the dataset, which loads the dataset again from the URL.
The queries waiting for their turn at that moment, and the queries received while the dataset loads again, get a `503` response, with a `Retry-After` header.
The worker is also restarted if it stops unexpectedly.
If the dataset cannot be loaded again (for example because the URL is not available anymore), the queries get a `500` response until Trifid is restarted.

## Options

- `url` (required): the location of the dataset.
  Values starting with `http://` or `https://` are fetched; any other value is a path to a local file, resolved from the current working directory (`file://` URLs are not supported).
- `contentType` (required): the format of the serialization. See below for the supported formats.
- `baseIri`: the base IRI to use to resolve the relative IRIs in the serialization.
  It is needed if the data contains relative IRIs.
- `graphName`: for triple serialization formats, the IRI of the named graph the triples are loaded to, unless `unionDefaultGraph` is `true`.
  If it is not set, the triples are loaded to the default graph.
- `unionDefaultGraph`: if `true`, the triples are loaded to the default graph, and `graphName` is ignored.
  Defaults to `false`.
  Queries always see the union of all graphs as their default graph: a query without a `GRAPH` clause matches all the data, whatever the value of this option.
  This option only decides whether the data is in the named graph, that is, whether a `GRAPH <graphName>` clause matches it.
- `queryLogLevel`: the log level for the queries. Defaults to `debug`.
- `queryTimeout`: the time a query has to complete, in milliseconds, including the time it waits for the queries before it.
  Defaults to `30000`.

Supported formats:

- [Turtle](https://www.w3.org/TR/turtle/): `text/turtle` or `ttl`
- [TriG](https://www.w3.org/TR/trig/): `application/trig` or `trig`
- [N-Triples](https://www.w3.org/TR/n-triples/): `application/n-triples` or `nt`
- [N-Quads](https://www.w3.org/TR/n-quads/): `application/n-quads` or `nq`
- [N3](https://w3c.github.io/N3/spec/): `text/n3` or `n3`
- [RDF/XML](https://www.w3.org/TR/rdf-syntax-grammar/): `application/rdf+xml` or `rdf`
- [JSON-LD](https://www.w3.org/TR/json-ld/): `application/ld+json` or `jsonld`.
  Remote contexts are not loaded: the context must be in the document.
