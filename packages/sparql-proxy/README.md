# Trifid plugin for `sparql-proxy`

## Quick start

Install this Trifid plugin using:

```sh
npm install @zazuko/trifid-plugin-sparql-proxy
```

And then add in the `config.yaml` file the following part:

```yaml
plugins:
  # […] your other plugins
  sparql-proxy:
    module: "@zazuko/trifid-plugin-sparql-proxy"
    paths: /query
    config:
      # The endpoint URL is the only required field
      endpointUrl: https://example.com/query

      # In case your endpoint requires authentication:
      username: admin
      password: secret
      # headers: # Optional headers to be sent with each request
      #   X-Custom-Header: "CustomValue"

      # # In case you want to add support for multiple endpoints
      # # Define the endpoints in the following way (the "default" endpoint is required)
      # # The default endpoint value will override the endpointUrl, username, password and headers values
      # # See the "Multiple endpoints" section below for more details
      # endpoints:
      #   default:
      #     url: https://example.com/query
      #     username: admin1
      #     password: secret1
      #     headers:
      #       X-Custom-Header: "CustomValueDefault"
      #   other:
      #     url: https://example.com/other-query
      #     username: admin2
      #     password: secret2
      #     headers:
      #       X-Custom-Header: "CustomValueOther"

      # Rewriting configuration
      datasetBaseUrl: http://example.org/ # The domain used by the IRIs in the data ; required to enable the rewriting
      allowRewriteToggle: true # Allow the user to toggle the rewrite configuration using the `rewrite` query parameter, even if `rewrite` is set to false
      rewrite: true # Enable the rewriting: `true`, `false` (default) or `auto`
      rewriteQuery: true # Allow rewriting the query (in case of rewriting)
      rewriteResults: true # Allow rewriting the results (in case of rewriting)

      # Map values of the `format` query parameter to the `Accept` header sent to the endpoint
      # None are defined by default: a `format` value only works once it is configured here
      formats:
        ttl: "text/turtle"
        jsonld: "application/ld+json"
        xml: "application/rdf+xml"
        nt: "application/n-triples"
        trig: "application/trig"
        csv: "text/csv"

      # Configure the log level for the queries
      queryLogLevel: debug # Log level for the queries

      # Configure the service description, see the "Service description" section below
      serviceDescriptionTimeout: 5000 # Maximum time to wait for the service description of the endpoint, in milliseconds
      # serviceDescriptionFormat: text/turtle # The `Accept` header used to fetch it (default: `*/*`)
```

## Requests

Without `paths`, the plugin handles `/query` and `/query/`, for the `GET` and `POST` methods.
Send the queries to `/query`: apart from the [service description](#service-description), the requests to `/query/` are redirected to `/query`, with their query string.
The redirect has a `302` status for `GET` requests, and a `307` status for `POST` requests, so that the client sends the body again.

The query is read from:

- the `query` query parameter, for `GET` requests
- the `query` field of a form (`application/x-www-form-urlencoded`) or of a JSON object (`application/json`), or the whole body with the `application/sparql-query` content type, for `POST` requests

A `POST` body larger than 25 MiB is answered with a `413` status.
To change this limit, set the `server.options.bodyLimit` option of the Trifid configuration, in bytes.

The plugin always sends the query to the endpoint as a `POST` request with a form `query` field.
It forwards the `Accept` header of the request, or sends `Accept: application/sparql-results+json` if the request has none.
A `format` query parameter that is configured in `formats` replaces it.

The response of the endpoint is passed on with its status and its body.
Its `Content-Type` is kept for SPARQL results (`application/sparql-results+json`, `application/sparql-results+xml`, `application/json`, `text/csv`, `text/tab-separated-values`), RDF (`text/turtle`, `application/n-triples`, `application/n-quads`, `application/trig`, `application/ld+json`, `application/rdf+xml`, `text/n3`) and `text/plain`, with its `charset` parameter.
Any other type, such as the `text/html` of an error page, is sent as `text/plain`, and the responses have an `X-Content-Type-Options: nosniff` header, so that a browser never runs a page of the endpoint from the origin of the instance.

The other errors are answered by the plugin:

- an unknown endpoint name in the `endpoint` query parameter gets a `404` (see [Selecting an endpoint](#selecting-an-endpoint));
- `?rewrite=true` without a `datasetBaseUrl` for the endpoint gets a `400` (see [Letting clients opt out](#letting-clients-opt-out));
- an endpoint that cannot be reached gets a `500`, with `Error while querying the endpoint` as body;
- if the plugin is configured to answer other methods than `GET` and `POST` (with `methods`), they get a `405`.

## Service description

A `GET` request without any query parameter returns a [service description](https://www.w3.org/TR/sparql11-service-description/) of the default endpoint.
Its format is negotiated with the `Accept` header of the request, among JSON-LD, N-Quads, N-Triples, N3 and Turtle; if none of them is acceptable, the plugin answers with a 406 error.

The plugin fetches the service description once, when it starts, using a `GET` request on the URL of the default endpoint.
It only keeps the properties of the SPARQL service description vocabulary, and sets `sd:endpoint` to the URL of the request.
If the endpoint does not answer within `serviceDescriptionTimeout` milliseconds (`5000` by default), or with an error, a minimal service description is returned instead.

`serviceDescriptionFormat` sets the `Accept` header of that request (`*/*` by default), for endpoints that need a specific format.

## Multiple endpoints

The plugin can proxy more than one SPARQL endpoint.
Define them in `endpoints`; one of them must be called `default`:

```yaml
plugins:
  sparql-proxy:
    module: "@zazuko/trifid-plugin-sparql-proxy"
    paths: /query
    config:
      endpoints:
        default:
          url: https://example.com/query
        other:
          url: https://example.com/other-query
          username: admin
          password: secret
```

Each endpoint supports `url` (required), `username`, `password` and `headers`.

Each endpoint, `default` included, also supports `datasetBaseUrl`, `rewrite` and `allowRewriteToggle`.
If not set, they fall back to the top-level values, not to the values of the `default` endpoint.
This way the endpoints can hold data using different domains:

```yaml
plugins:
  sparql-proxy:
    module: "@zazuko/trifid-plugin-sparql-proxy"
    paths: /query
    config:
      rewrite: true
      endpoints:
        default:
          url: https://example.com/query
          datasetBaseUrl: http://example.org/
        other:
          url: https://example.com/other-query
          datasetBaseUrl: http://other.example.org/
          allowRewriteToggle: false
```

If `endpoints.default.url` is not an absolute URL, the top-level `endpointUrl`, `username`, `password` and `headers` values are used for the default endpoint.

This is needed because the `globals` section is merged into the configuration of every plugin, this one included.
The `globals.endpoints` that tells the other plugins to query the SPARQL proxy (`default.url: /query`, see below) also becomes the `endpoints` of this plugin, and `/query` must not be proxied to itself.

### Selecting an endpoint

A request is sent to the default endpoint, unless:

- the `endpoint` query parameter is set, for example `/query?endpoint=other&query=…`;
- or the `endpointName` cookie is set, for example `endpointName=other`.

The query parameter takes precedence over the cookie.
When a request selects an endpoint other than `default`, the response sets the `endpointName` cookie for a month, so that the following requests of that browser use the same endpoint.
Selecting `default` again clears the cookie.

Only letters, digits and `-` are kept from the endpoint name.
An unknown endpoint name in the `endpoint` query parameter returns a 404 error, and does not change the cookie.
An unknown endpoint name in the cookie, for example after removing that endpoint from the configuration, is ignored: the default endpoint is used, and the cookie is cleared.

### Dereferencing from a specific endpoint

The [entity renderer](../entity-renderer/) can render the resources of any of the endpoints, if it queries the SPARQL proxy and has `allowEndpointSwitch` enabled:

```yaml
globals:
  endpoints:
    default:
      url: /query # the path of the SPARQL proxy

plugins:
  entity-renderer:
    module: "@zazuko/trifid-entity-renderer"
    config:
      allowEndpointSwitch: true
```

Then `/path/resource?endpoint=other` renders `/path/resource` with the data of the `other` endpoint.
The entity renderer also reads the `endpointName` cookie, but it does not set it: the links of the rendered page do not keep the `endpoint` query parameter.

Keep `rewrite` disabled on the SPARQL proxy (`rewrite: false`, the default value) and let the entity renderer do the rewriting.
The entity renderer queries the SPARQL proxy through the address the instance listens on, for example `http://localhost:8080/query`.
With the rewriting enabled, the SPARQL proxy would rewrite the results to that internal address, and the rendered resources would get wrong IRIs.
This is why the `docker-sparql` instance shipped with Trifid sets `rewrite: false` on the SPARQL proxy.

## Rewriting the domain of the data

The IRIs in a dataset usually use a different domain than the one the instance is served from.
For example the data can use `http://example.org/path/resource` while the instance is served from `https://example.com`.

Set `datasetBaseUrl` to the domain used by the data and enable `rewrite` to translate between the two.
The `rewrite` option accepts the following values:

- `false` (default value): the rewriting is disabled
- `true`: the rewriting is enabled; a `datasetBaseUrl` is then required, else the plugin fails to start
- `auto`: the rewriting is enabled if `datasetBaseUrl` is a valid URL, else it is disabled

For example:

```yaml
plugins:
  sparql-proxy:
    module: "@zazuko/trifid-plugin-sparql-proxy"
    paths: /query
    config:
      endpointUrl: https://example.com/query
      datasetBaseUrl: http://example.org/
      rewrite: true
```

With that configuration:

- `rewriteQuery` translates the IRIs of the **incoming query** from the domain of the instance to the domain of the data, so that a query for `https://example.com/path/resource` reaches the endpoint as `http://example.org/path/resource`
- `rewriteResults` translates the IRIs of the **query results** back to the domain of the instance, so that clients receive `https://example.com/path/resource`

Both are enabled by default and can be disabled individually.

`datasetBaseUrl` is often defined once in the `globals` section of the configuration, in which case every plugin — including this one — picks it up automatically:

```yaml
globals:
  datasetBaseUrl: http://example.org/
```

This alone does not enable the rewriting of this plugin: `rewrite` still has to be set to `true` or `auto`.

### Letting clients opt out

With `allowRewriteToggle` enabled (the default), a client can override the configured behaviour per request using the `rewrite` query parameter, for example `?rewrite=false` to get the raw IRIs of the data.
`?rewrite=true` requires a `datasetBaseUrl` to be configured for the endpoint: without it, the request gets a `400` status.

### Rewriting and subpaths

When the instance is served under a [subpath](https://github.com/zazuko/trifid#serving-under-a-subpath) using `server.subpath`, the rewriting takes it into account automatically.

With `server.subpath: /SUBPATH` and `datasetBaseUrl: http://example.org/`, the results are rewritten to `https://example.com/SUBPATH/path/resource`, so the IRIs stay dereferenceable.
No additional configuration is required.
