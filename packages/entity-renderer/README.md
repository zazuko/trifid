# Trifid plugin to render entities

## Quick start

Install this Trifid plugin using:

```sh
npm install @zazuko/trifid-entity-renderer
```

And then add in the `config.yaml` file the following part:

```yaml
plugins:
  # […]
  entity-renderer:
    module: "@zazuko/trifid-entity-renderer"
    config:
      # ignore some specific paths
      ignorePaths:
        - /query
```

The plugin answers a 404 for the paths listed in `ignorePaths` (default value is `["/query"]`, or `["/SUBPATH/query"]` with `server.subpath: /SUBPATH`).
They are compared with the full path of the request, without the query string and including the subpath: with `server.subpath: /SUBPATH`, write `/SUBPATH/query`.

## Define your own css/template

Specify the path where the handlebars template is located:

```yaml
plugins:
  # […]
  entity-renderer:
    module: "@zazuko/trifid-entity-renderer"
    config:
      path: file:./some-path/your-template.hbs
```

The template is rendered inside the page layout of Trifid, with these variables:

- `dataset`: the HTML of the rendered resource; insert it with triple braces (`{{{ dataset }}}`), so that it is not escaped;
- `entityLabel`: the label of the resource;
- `entityUrl`: the IRI of the resource, as it is served by the instance;
- `metadata.namedGraphs`: the named graphs of the resource, when `showNamedGraphs` is enabled, each with `namedGraph` (the IRI of the graph), `namedGraphLabel` (the IRI, shortened with known prefixes) and `quadsCount` (the number of triples of the resource in the graph);
- `jsonld`: the description of the resource, serialized as JSON-LD; read it with the `parseJson` helper (see below);
- `config`: the configuration of the plugin.

The variables of all templates (`subpath`, `session` and `locals`, see [Templates](https://github.com/zazuko/trifid#variables-and-helpers-of-the-templates)) are available too.
The default template, [`views/render.hbs`](./views/render.hbs), is a good starting point.

The `parseJson` helper of Trifid parses `jsonld`, so that the template can read the values of the resource.
The shape of the JSON-LD depends on the data:

- a description with a single node, such as a resource without blank nodes, is that node;
- a description with several nodes has them in a `@graph` list;
- the classes of a node (`rdf:type`) are in `@type`;
- a property with a single value has that value, and one with several values has a list;
- a value is a string for a plain literal, and an object otherwise, with `@value` and `@language` or `@type` for a literal, or `@id` for an IRI or a blank node.

```handlebars
{{#with (parseJson jsonld)}}
  {{#if this.[@graph]}}
    {{#each this.[@graph]}}
      <p>{{this.[@id]}}</p>
    {{/each}}
  {{else}}
    <h1>{{this.[http://schema.org/name]}}</h1>
  {{/if}}
{{/with}}
```

## Rendering options

Under the hood, this plugin uses [rdf-entity-webcomponent](https://github.com/zazuko/rdf-entity-webcomponent), that accepts the same configuration options.
The plugin uses its own defaults, which differ from the ones of the web component: `compactMode`, `technicalCues`, `showImages`, `embedBlankNodes` and `embedLists` are `true` by default.

Add any of these options under the config section:

```yaml
plugins:
  # […]
  entity-renderer:
    module: "@zazuko/trifid-entity-renderer"
    config:
      compactMode: false
      technicalCues: true
      embedNamedNodes: false
```

| Option               | Default                    | Description                                                                             |
| -------------------- | -------------------------- | --------------------------------------------------------------------------------------- |
| `compactMode`        | `true`                     | Group the values of a same property, and the properties having a same value             |
| `technicalCues`      | `true`                     | Show the vocabulary, language and datatype next to the labels                           |
| `simplifiedMode`     | `false`                    | Hide `rdf:type` and the label properties (see `labelProperties`)                        |
| `labelProperties`    | see below                  | The properties the labels are read from, as a list of IRIs ordered by priority          |
| `propertyOrder`      | `[]`                       | The properties to display first, in this order (see below)                              |
| `showImages`         | `true`                     | Show the values of `schema:image` and `foaf:img` as images                              |
| `preferredLanguages` | `["en", "fr", "de", "it"]` | The languages to show the labels in, ordered by priority                                |
| `highlightLanguage`  | default language           | Highlight the literals in this language, and show the label of the resource in it first |
| `embedBlankNodes`    | `true`                     | Show the blank nodes used as objects inline                                             |
| `embedNamedNodes`    | `false`                    | Show the named nodes used as objects inline                                             |
| `embedLists`         | `true`                     | Show the RDF lists as ordered lists                                                     |
| `maxLevel`           | `3`                        | The maximum depth of the embedded nodes                                                 |
| `debug`              | `false`                    | Add a table with all the triples fetched for the resource below it                      |
| `showNamedGraphs`    | `true`                     | Add a table with the number of triples of the resource in each named graph below it, see `namedGraphsQuery` |

The default `labelProperties` are `foaf:name`, `skos:prefLabel`, `schema:name` and `rdfs:label`:

```yaml
labelProperties:
  - http://xmlns.com/foaf/0.1/name
  - http://www.w3.org/2004/02/skos/core#prefLabel
  - http://schema.org/name
  - http://www.w3.org/2000/01/rdf-schema#label
```

### Language of the labels

The labels are shown in the first of these languages:

1. the `highlightLanguage` query parameter, for one request;
2. the language selected by the user, with the `lang` query parameter, the `i18n` cookie, or the `Accept-Language` header of the browser (see [Language selection](https://github.com/zazuko/trifid#language-selection));
3. the configured `highlightLanguage`;
4. the default language of the instance (`globals.languages.default`).

A resource without a label in that language shows a label in the first of the `preferredLanguages` that has one (a label in `de-CH` matches `de`), then in any other language, and otherwise the end of its IRI.
The label properties keep their priority: the languages are tried for each of the `labelProperties`, in their order.

### Property order

By default, `rdf:type` is displayed first, then the other properties, sorted by IRI.
`propertyOrder` lists the properties to display first, in this order; the other ones keep the default order.
The properties can be IRIs, or prefixed names with these prefixes: `schema`, `rdf`, `rdfs`, `skos`, `skosxl`, `foaf`, `dash`, `xsd`, `sh` and `vcard`.

```yaml
propertyOrder:
  - schema:name
  - schema:description
  - http://example.org/custom
```

### Rich literals: Markdown, HTML and XML

Literals can be rendered as Markdown, HTML or XML instead of plain text.
This is disabled by default.
Each format is configured with the same four options, shown here for Markdown (replace `markdown` by `html` or `xml`):

| Option               | Default                      | Description                                                                     |
| -------------------- | ---------------------------- | ------------------------------------------------------------------------------- |
| `renderMarkdown`     | `false`                      | Enable the format                                                               |
| `markdownDatatypes`  | well-known datatypes (below) | Datatypes of the literals to render, as IRIs or prefixed names; `*` for any one |
| `markdownProperties` | none                         | Properties whose literal values are rendered, whatever their datatype           |
| `markdownFeatures`   | `strong`, `emphasis`, `link`, `break` | Kinds of items to render; the other ones are displayed as text         |

```yaml
plugins:
  # […]
  entity-renderer:
    module: "@zazuko/trifid-entity-renderer"
    config:
      renderMarkdown: true
      markdownProperties:
        - schema:description
      markdownFeatures: [strong, emphasis, link, break, list]
      renderHtml: true
```

- Default datatypes:
  - Markdown: `https://www.iana.org/assignments/media-types/text/markdown`, `http://www.w3.org/ns/iana/media-types/text/markdown#Resource` and `http://ns.ontowiki.net/SysOnt/Markdown`
  - HTML: `rdf:HTML`, `https://www.iana.org/assignments/media-types/text/html` and `http://www.w3.org/ns/iana/media-types/text/html#Resource`
  - XML: `rdf:XMLLiteral`, `https://www.iana.org/assignments/media-types/application/xml` and `http://www.w3.org/ns/iana/media-types/application/xml#Resource`
- Features: `strong`, `emphasis`, `link` and `break` by default, and also `strikethrough`, `code`, `codeblock`, `heading`, `list`, `blockquote`, `image`, `table` and `rule`.
- XML is rendered like HTML (XHTML elements, by local name); the other elements are reduced to their text.
- The rendered content is sanitized: scripts, styles, event handlers and other attributes are removed, raw HTML in Markdown is displayed as text, links only use `http`, `https` or `mailto`, and images only use `http` or `https`.
- The prefixed names can use these prefixes: `schema`, `rdf`, `rdfs`, `skos`, `skosxl`, `foaf`, `dash`, `xsd`, `sh` and `vcard`.

The defaults are the ones of [rdf-entity-webcomponent](https://github.com/zazuko/rdf-entity-webcomponent#rich-literals-markdown-html-and-xml).

## Rewriting

You can configure if the plugin needs to perform any rewriting on the result to the SPARQL queries.

You can use the following configuration option `rewrite` and set it to one of those value:

- `auto` (default value): if the `datasetBaseUrl` configuration value is defined (globally or at the scope of this plugin), then it will behaves as if the value was set to `true`, else like `false`
- `true`: rewrite the result of the SPARQL queries by replacing the `datasetBaseUrl` value with the current domain. The `datasetBaseUrl` configuration value is then required: the plugin fails to start without it.
- `false`: this will disable the rewriting mechanism. This is useful if your triples are already matching the domain name where your Trifid instance is deployed.

`datasetBaseUrl` can also be a list, if the data uses more than one domain:

```yaml
plugins:
  # […]
  entity-renderer:
    module: "@zazuko/trifid-entity-renderer"
    config:
      datasetBaseUrl:
        - http://example.org/
        - http://other.example.org/
```

The plugin tries them in order, and renders the resource using the first one for which the resource exists.

## Follow redirects

Using SPARQL it is possible to define some redirects.
This plugin can follow those redirects and render the final resource, if the `followRedirects` configuration option is set to `true`.

The default value is `false`.

```yaml
plugins:
  # […]
  entity-renderer:
    module: "@zazuko/trifid-entity-renderer"
    config:
      followRedirects: true
      redirectQuery: "…" # Select query used to get the redirect target ; needs to return a row with `?responseCode` and `?location` bindings.
```

The `{{iri}}` placeholder of `redirectQuery` is replaced by the IRI of the requested resource, as it appears in the data (after rewriting).
Only the first row is used: `?location` is the target of the redirect, and `?responseCode` the HTTP status code of the redirect, as a number like `301` or `302`.

The default redirect query supports `http://www.w3.org/2011/http#` and `http://www.w3.org/2006/http#` prefixes.
It reads the redirects from named graphs only (`GRAPH ?g`), and takes the status code from the end of the IRI of `http:responseCode`, after its `#`: the IRI has to end with the status code, such as `#301`.
For example, in TriG:

```turtle
@prefix http: <http://www.w3.org/2011/http#> .

<http://example.org/redirects> {
  [] a http:GetRequest ;
    http:requestURI <http://example.org/old> ;
    http:response [
      a http:Response ;
      http:location <http://example.org/new> ;
      http:responseCode <http://www.w3.org/2011/http-statusCodes#301>
    ] .
}
```

A request for `http://example.org/old` is then redirected to `http://example.org/new`, with a `301` status.
The redirect is only looked for once the resource is found with `resourceExistsQuery`: with the default query, `http://example.org/old` needs some triples of its own, as subject, in the default graph of the endpoint.
A response code given as a literal (`301`) is not read, and the resource is rendered without any redirect; an IRI that does not end with a number (such as `http-statusCodes#MovedPermanently`) makes the request fail.

## Formats

The plugin renders an HTML page, or returns the triples of the resource in other formats, using the `format` query parameter, for example `/path/resource?format=ttl`:

| `format` | Media type              |
| -------- | ----------------------- |
| `html`   | `text/html`             |
| `ttl`    | `text/turtle`           |
| `jsonld` | `application/ld+json`   |
| `xml`    | `application/rdf+xml`   |
| `nt`     | `application/n-triples` |
| `trig`   | `application/trig`      |
| `csv`    | `text/csv`              |

The `format` values are case-sensitive: `?format=TTL` is not a known value.
Without a known `format` value, the format is negotiated using the `Accept` header of the request, among the media types above.
The HTML page is returned when the request has no `Accept` header, or when none of these media types is acceptable.
A wildcard accepts them all, and then gives Turtle: `Accept: */*`, which tools like `curl` and `fetch` send by default, returns Turtle, while browsers ask for HTML.

The CSV output has a row for each value: a `key` (the predicate, or `@id` and `@type`) and a `value` column.
When the description has several subjects, such as the resource and the nodes it links to, a `subject` column comes first, with the subject of each row.

N-Triples is streamed: the triples are sent while the endpoint returns them, without loading the whole description in memory, which suits large resources.
As N-Triples has no graphs, the triples are written without their graph names.
The other formats are serialized once the whole description has been read.

## Query parameters

The following query parameters change the rendering of a single request:

- `technicalCues`, `compactMode`, `simplifiedMode`, `embedBlankNodes`, `embedNamedNodes`, `embedLists`, `debug` and `showNamedGraphs`: override the [rendering option](#rendering-options) of the same name, with `true` or `false`; they can be remembered for the next pages, see [Remembering the rendering options](#remembering-the-rendering-options).
  Any other value, an empty one included (`?debug`), turns the option off, except for `compactMode`, which it turns on.
- `maxLevel`: override the `maxLevel` rendering option with a number from 1 to 999 (another value is ignored), and can be remembered too
- `lang`: select the language of the session, as on any page of Trifid (see [Language selection](https://github.com/zazuko/trifid#language-selection)); it is remembered in a cookie, and the labels are shown in it.
  Only a language of `globals.languages.supported` is selected and remembered: another language is only put first in `preferredLanguages`, for this request.
- `highlightLanguage`: show the labels in this language, and highlight the literals in it, for this request only; any language can be given
- `format`: the format of the response, see [Formats](#formats)
- `membersAfter`, `membersBefore` and `membersOrder`: select a page of the members of a collection, and their order (`asc` or `desc`), see `collectionPaging` below
- `disableSchemaUrlRedirect`: see `enableSchemaUrlRedirect` below
- `endpoint`: see `allowEndpointSwitch` below
- `resetRenderingOptions`: forget the remembered rendering options, see [Remembering the rendering options](#remembering-the-rendering-options)

A parameter given more than once uses its first value.

### Remembering the rendering options

With `persistRenderingOptions: true` (`false` by default), the rendering options given in the query string are remembered in a cookie for a month, so that they also apply to the next resources the user browses:

```yaml
plugins:
  entity-renderer:
    module: "@zazuko/trifid-entity-renderer"
    config:
      persistRenderingOptions: true
```

For example, after a visit to `/amy?technicalCues=false`, the technical cues are hidden on the other pages too, until a page is visited with `?technicalCues=true`.
For each rendering option, a value given in the query string wins over the remembered one, which wins over the configured one.

The `resetRenderingOptions` query parameter (`?resetRenderingOptions`, or `?resetRenderingOptions=true`) forgets the remembered options, and removes the cookie: the page is shown with the configured options again.
The rendering options given with it are applied, and become the only remembered ones: `?resetRenderingOptions&technicalCues=false` only remembers `technicalCues`.

Only the options listed above are remembered (`technicalCues`, `compactMode`, `simplifiedMode`, `embedBlankNodes`, `embedNamedNodes`, `embedLists`, `debug`, `showNamedGraphs` and `maxLevel`), and only with a valid value: `true` or `false`, or a number for `maxLevel`.
They are stored in the `entityRendererOptions` cookie, which the scripts of the page cannot read.
As the pages then depend on this cookie, the responses of the entity renderer have a `Vary: Cookie` header, so that a cache does not give a page to users who chose other options.

## Queries and errors

Every query to the endpoint sends the language of the request in a `Cookie: i18n=<language>` header.
With `allowEndpointSwitch`, the header also has the `endpointName` cookie, when another endpoint than `default` is selected.

The queries of a request (the existence check, the redirect, the description, the queries of a collection page, the named graphs and the labels) are aborted when the client goes away before the page is sent, so that the endpoint does not keep running them.

When the endpoint fails (the existence check, the redirect, the description or the queries of a [collection page](#other-configuration-options) are rejected, or the description cannot be read), the error is logged and the request gets a `502 Bad Gateway`, and not a `404 Not Found` that a cache could keep for a resource that exists.
The failures of the other queries (the labels, the named graphs, and the count of the members of a collection) are only logged: the page is shown without what they give.
Invalid paging parameters (`membersAfter`, `membersBefore` and `membersOrder`) get a `400 Bad Request`.
Other errors, such as a template that cannot be rendered, get a `500 Internal Server Error`.

## Other configuration options

The custom queries below can use the `{{iri}}` placeholder, which is replaced by the IRI of the requested resource, as it appears in the data (after rewriting).
Put the placeholder inside `<…>` (`<{{iri}}>`) or inside a double-quoted string (`"{{iri}}"`), and not in a regular expression: the IRI is built from the request, including its host.
A request whose IRI contains a character that cannot appear in such a query (`<`, `>`, `"`, `{`, `}`, `|`, `^`, `` ` ``, `\`, a space or a control character) gets a `404 Not Found`, without any query.

- `resourceExistsQuery`: The `ASK` query to check whether the resources exists or not (default value is `ASK { <{{iri}}> ?p ?o }`).
- `resourceGraphQuery`: The query to fetch the actual triples of the resource (default value is `DESCRIBE <{{iri}}>`).
- `resourceGraphQueryAcceptHeader`: The value to set in the `Accept` header when performing the resource graph query (default value is `application/n-triples, text/turtle;q=0.9`).
  The answer is parsed according to its `Content-Type`, which can be any RDF format: N-Triples, Turtle, N-Quads, TriG, JSON-LD or RDF/XML.
  As a `DESCRIBE` returns a graph, N-Triples is enough, and all common endpoints can return it, or Turtle; the named graphs are read with `namedGraphsQuery`.
- `containerExistsQuery`: The `ASK` query to check whether the container exists or not.
  By default, a container exists if the IRI of some subject starts with the IRI of the container (`ASK { ?s a ?o. FILTER STRSTARTS(STR(?s), "{{iri}}") }`).
- `containerGraphQuery`: The query to fetch the actual triples of the container.
  By default, it returns the types of the subjects whose IRI starts with the IRI of the container (`CONSTRUCT { ?s a ?o. } WHERE { ?s a ?o. FILTER STRSTARTS(STR(?s), "{{iri}}") }`).
- `containerGraphQueryAcceptHeader`: The value to set in the `Accept` header when performing the container graph query (default value is `application/n-triples, text/turtle;q=0.9`).
- `namedGraphsQuery`: The `SELECT` query that gives the named graphs the resource has triples in, for the table shown with `showNamedGraphs`.
  It returns the IRI of each graph in `?graph`, and its number of triples in `?count`.
  By default, it counts the triples whose subject is the resource, in each named graph:

  ```sparql
  SELECT ?graph (COUNT(*) AS ?count)
  WHERE {
    GRAPH ?graph {
      <{{iri}}> ?p ?o
    }
  }
  GROUP BY ?graph
  ORDER BY DESC(?count)
  ```

  It is a query of its own because most endpoints do not tell which named graphs the triples of a `DESCRIBE` come from, and some put them all in the default graph.
  It only runs for the HTML page of a resource (not a container) when the table is shown; when it fails, the page is shown without the table.
  The table only lists named graphs, and is not shown when the resource is in none of them.
- `resourceNoSlash`: If set to `true`, an IRI ending with a `/` is handled as a container, using `containerExistsQuery` and `containerGraphQuery` instead of the resource queries.
  If set to `false`, it is handled as any other resource, and the container logic never runs.
  Set it to `false` if the IRIs of your resources end with a `/`.
  The default value is `true`.
- `additionalRewrites`: An array of additional rewrite rules, in case the default rewriting is enabled but it not enough.
  Each rule is either a string or an object with the following properties:
  - `find`: the string to find
  - `replace`: the string to replace with (optional, the default value is the origin of the instance, including its subpath, for example `https://example.com/SUBPATH/`)
- `enableSchemaUrlRedirect`: If set to `true`, a request for the HTML page of a resource that has a `schema:URL` value with the `xsd:anyURI` datatype is redirected (HTTP 302) to that URL.
  Requests for other formats are not redirected.
  The default value is `false`.
  If enabled, the user can still disable this behavior by either:
  - setting the `disableSchemaUrlRedirect` query parameter to `true`
  - setting the `x-disable-schema-url-redirect` header to `true`
- `collectionPaging`: Show the members of large collections one page at a time in the HTML page, instead of all of them.
  It is disabled by default, and supports the following options:
  - `type`: The IRI of the type (`rdf:type`) of the collections, required.
  - `membershipPredicate`: The IRI of the predicate that links a collection to its members, required.
  - `pageSize`: The number of members on a page, from `1` to `10000`, `100` by default.
  - `order`: The order of the members, by IRI: `asc` (ascending, by default) or `desc` (descending).
    A visitor can change it with the `membersOrder` query parameter.
  - `showCount`: Whether to count the members, to show the position of the page (`26–50 / 250`), `true` by default.
    Counting takes one more query on each page: set it to `false` if it is too slow on the endpoint.
    If the count fails, the page is shown without it.
  - `downloadFormat`: The format of the download button, as a value of the `format` query parameter: `nt` (N-Triples, by default), `ttl`, `jsonld`, `xml` or `trig`.

  The HTML page of a resource with that type shows:
  - the members of the current page, ordered by IRI in the configured order: the members that are not IRIs (blank nodes or literals) are not shown;
  - the other properties of the collection, with one level of blank nodes: the configured `resourceGraphQuery` is not used for these pages;
  - when the members do not fit on one page, a navigation bar before and after them, without any word, so that it reads the same in all languages:
    the position of the page and the number of members (`26–50 / 250`), and buttons with inline SVG icons for the first, previous and next pages (with the `membersAfter` and `membersBefore` query parameters), to reverse the order, and to download the whole description in the `downloadFormat`.
    Its links keep the other query parameters of the request, and have labels for assistive technologies.

  The other formats (Turtle, N-Triples, JSON-LD, …) still return the whole description.

  ```yaml
  collectionPaging:
    type: https://cube.link/ObservationSet
    membershipPredicate: https://cube.link/observation
    pageSize: 100
    order: desc
    downloadFormat: ttl
  ```

  As the other properties are read with one level of blank nodes only, RDF lists and nested blank nodes are not supported in them: the deeper blank nodes are shown without their properties, and an RDF list makes the page fail with a `500` status.

  Invalid paging parameters get a `400 Bad Request`: a `membersAfter` or `membersBefore` parameter that is empty, repeated, or that has a character that cannot appear in an IRI, both of them in the same request, or a `membersOrder` other than `asc` or `desc`.
  They are checked for the HTML page of any resource, before checking whether it is a collection.

- `labelLoader`: Fetch the labels of the IRIs that the resource references but that have no label in its data, using additional queries.
  Labels are only fetched if this option is set; use `labelLoader: {}` to enable it with the default values.
  It supports the following options:
  - `chunkSize`: The number of IRIs labels are fetched for in each query, `30` by default.
  - `concurrency`: The number of queries running at the same time, `2` by default.
  - `timeout`: The timeout of each query, in milliseconds, `1000` by default.
    When a query fails or times out, the other queries are aborted (the running ones) or dropped (the ones that have not started yet), and the page is rendered with the labels fetched so far.
  - `operation`: How the queries are sent to the endpoint: `get`, `postUrlencoded` or `postDirect`.
    By default, the `operation` of the endpoint is used (`get` unless configured otherwise in `globals.endpoints`).
    With `postUrlencoded` or `postDirect`, the IRIs of a chunk are sent in the body of a `POST` request instead of the URL, which servers and proxies limit in length (often to about 8 KB): use it with large `chunkSize` values or long IRIs.
    HTTP caches usually do not cache `POST` requests.
  - `labelNamespaces`: Only fetch labels for the IRIs starting with one of these values, as a list.
    `labelNamespace` accepts a single value.
    By default, labels are fetched for all IRIs.
- `labelLoader.labelQuery`: The `CONSTRUCT` query used to fetch the labels of the terms that do not have one yet.
  The `{{iris}}` placeholder is replaced by the IRIs of the current chunk, and the `{{predicates}}` placeholder by the configured `labelLoader.predicates`, both as a space separated list of `<...>` terms.
  The default query is:

  ```sparql
  CONSTRUCT {
    ?uri ?predicate ?label .
  } WHERE {
    GRAPH ?g {
      ?uri ?predicate ?label
      VALUES ?predicate { {{predicates}} }
      VALUES ?uri { {{iris}} }
    }
  }
  ```

  In most cases configuring the predicates is enough and the query does not have to be replaced at all.
- `labelLoader.predicates`: The predicates a label can be found under, as a list of IRIs.
  They are used both to decide which terms are still missing a label, and — through the `{{predicates}}` placeholder — in the query that fetches them.
  The default value is `["http://schema.org/name"]`.

  Instances that model their labels differently can widen this, for example to match the properties the renderer itself displays labels from:

  ```yaml
  labelLoader:
    chunkSize: 30
    concurrency: 2
    timeout: 4000
    predicates:
      - http://xmlns.com/foaf/0.1/name
      - http://www.w3.org/2004/02/skos/core#prefLabel
      - http://schema.org/name
      - http://www.w3.org/2000/01/rdf-schema#label
  ```
- `labelLoader.maxTerms`: The maximum number of terms labels are fetched for, `1000` by default.
  Labels are fetched in chunks of `chunkSize`, so an entity referencing a very large number of unlabelled IRIs would otherwise queue
  thousands of queries against the SPARQL endpoint to render a single page.
  When the limit is reached, a warning is logged and the remaining terms are rendered with their IRI instead of a label.
  Set it to `0` to remove the limit.
- `allowEndpointSwitch`: If set to `true`, the plugin will allow the user to switch the endpoint by setting the `endpoint` query parameter.
  This will inject a `endpointName` cookie while querying the SPARQL endpoint and is meant to be used with the `sparql-proxy` Trifid plugin.
  See [Dereferencing from a specific endpoint](../sparql-proxy/README.md#dereferencing-from-a-specific-endpoint) for a complete configuration.
  The default value is `false`.
  This option is experimental and might change or be removed in the future.

## Run an example instance

Build the packages first, with `pnpm build` at the root of the repository, then run, in the `packages/entity-renderer` directory:

```sh
pnpm run example-instance
```

Or run it from the sources, without building:

```sh
node --conditions=source examples/run-instance.js
```

And go to http://localhost:3000/ to see the result.
