# trifid-plugin-yasgui

YASGUI for Trifid.
This plugin does the static file hosting for all YASGUI files and renders an index page that points to the given endpoint URL.

## Quick start

Install this Trifid plugin using:

```sh
npm install trifid-plugin-yasgui
```

And then add in the `config.yaml` file the following part:

```yaml
plugins:
  # […] your other plugins
  yasgui:
    module: trifid-plugin-yasgui
    paths: # by default
      - /sparql
      - /sparql/
    config:
      endpointUrl: https://example.com/query
      urlShortener: https://example.com/api/v1/shorten
      defaultQuery: |
        PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>
        PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

        SELECT * WHERE {
          ?sub ?pred ?obj .
        } LIMIT 10
      # …other configuration fields
```

## Configuration

The following options are supported:

- `endpointUrl`: URL of the SPARQL endpoint queried by YASGUI (default: `/query`).
  A path starting with `/` points at the instance, under its subpath: with `server.subpath: /SUBPATH`, `/query` becomes `/SUBPATH/query`.
  Another relative path, such as `query`, is resolved by the browser against the URL of the YASGUI page (`/sparql/`).
- `urlShortener`: URL of a URL shortener service.
  YASGUI sends it a `POST` request with the `Content-Type: application/json` header and a body like `{"url": "<long URL of the query>"}`, and expects the short URL as plain text in the response (for example `https://example.com/s/x8Z1a`).
  If `urlShortener` is not defined, the short URL feature is disabled in YASGUI.
- `template`: Path to an alternative template (default: `views/yasgui.hbs`), see [Custom template](#custom-template)
- `catalog`: Array of SPARQL endpoint URLs to show in the endpoint list of the YASGUI interface (default: empty array).
  They are used as given, without being resolved.
  The `endpointUrl` is always added to the list, and duplicates are removed.
  Any value that is not an array makes Trifid fail at startup.
- `defaultQuery`: Default query that will be shown in the YASGUI interface (default: the default query of YASGUI).
- `mapKind`: Map kind to use in the YASGUI interface (default: `default`; supported values: `default`, `swisstopo`).
  Any other value makes Trifid fail at startup.

## Custom template

A custom template is rendered inside the page layout of Trifid, with these variables:

- `endpoint`: the endpoint URL, as a JavaScript string; `new URL({{{ endpoint }}}, window.location.href)` resolves it in the browser;
- `catalog`: the `catalog` option, as a JavaScript array;
- `defaultQuery`: the default query, as a JavaScript string;
- `catalogueEndpoints`: the `catalog` and the endpoint URL, as a JavaScript array;
- `endpointUrl`: the endpoint URL, as text;
- `urlShortener`: the `urlShortener` option, as text;
- `mapKind`: the `mapKind` option, as text.

The endpoint URL includes the subpath when it starts with `/`, and is not resolved: the browser resolves it.
The JavaScript values are serialized with `serializeForScript` of `trifid-core`, so that they can be inserted with triple braces in an inline script, such as `const defaultQuery = {{{ defaultQuery }}};`.The variables of all templates, such as `subpath`, are available too: the files of YASGUI are served under `{{subpath}}yasgui-dist/`.
See the default template, [`views/yasgui.hbs`](./views/yasgui.hbs).

## Result plugins

On top of the plugins provided by YASGUI, this Trifid plugin registers two additional ways to look at the results of a query.

### Map

Renders the geometries of the result set on a [Leaflet](https://leafletjs.com/) map.
It picks up every value typed as `geo:wktLiteral` (`http://www.opengis.net/ont/geosparql#wktLiteral`), and all the geometry types of WKT are supported.
Coordinates are expected to be WGS84 (`EPSG:4326`).

Clicking a geometry opens a popup with the other values of the row it comes from.
If a `<column>Label` column exists next to a geometry column, its value is used as the title of that popup.

The base map is controlled by the `mapKind` option: `default` uses OpenStreetMap tiles, and `swisstopo` uses the Swisstopo tiles, and lets users switch between the national map and the aerial imagery.

### Pivot

Cross-tabulates the result set: pick a variable for the rows, one for the columns (or `(none)`), an aggregation (count, count unique, sum, average, minimum or maximum) to compute for every cell, and the variable whose values are aggregated (`Value`).
Sum, average, minimum and maximum only take into account the values that can be read as numbers, so they need a `Value` variable holding numbers.
When `Value` is `(none)`, the values of the row variable are aggregated.
Totals are computed for each row and column.
This is useful to summarise a result set without having to write a new query with `GROUP BY`.
