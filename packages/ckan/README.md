# CKAN harvester endpoint

This is a small HTTP endpoint that gathers datasets that are publishable to
opendata.swiss, transforms them to be compatible with the CKAN harvester and
outputs a format (a rigid form of RDF/XML) that the harvester can read.

The format expected by the harvester is described on
https://handbook.opendata.swiss/fr/content/glossar/bibliothek/dcat-ap-ch.html (fr/de).

In order to be considered as a "publishable" dataset by this endpoint, a
dataset must follow the following conditions:

- it **has** the `dcat:Dataset` type
- it **has one and only one** `dcterms:identifier`
- it **has** the requested organization as `dcterms:creator` (see the `organization` query parameter below)
- it **has** `schema:workExample` with value `<https://ld.admin.ch/application/opendataswiss>`
- it **has** `schema:creativeWorkStatus` with value `<https://ld.admin.ch/vocabulary/CreativeWorkStatus/Published>`
- it **does not have** `schema:validThrough`
- it **does not have** `schema:expires`

The endpoint copies the following properties with their original value.
Make sure they follow [the CKAN spec](https://handbook.opendata.swiss/fr/content/glossar/bibliothek/dcat-ap-ch.html).

- `dcterms:title`
- `dcterms:description`
- `dcterms:issued`
- `dcterms:modified`
- `dcterms:creator`
- `dcat:contactPoint` (only if it is a single blank node typed `vcard:Organization` or `vcard:Individual`)
- `dcterms:language`
- `dcat:landingPage`
- `dcterms:spatial`
- `dcterms:coverage`
- `dcterms:temporal`
- `dcat:keyword` (literals without a language are ignored)
- `foaf:page`

The following properties are populated by the endpoint:

- `dcterms:identifier`

  If the original `dcterms:identifier` already contains an "@", it is copied
  as-is. Otherwise, an identifier is created with the shape
  `<dcterms:identifier value>@<creator slug>`, where "creator slug" is
  the last segment of the URI of the value of `dcterms:creator`.

- `dcterms:publisher`

  Each `dcterms:publisher` is output as a `foaf:Organization`.
  If the publisher is an IRI, it is used as `rdf:about` of the organization,
  and its `schema:name` values are used as `foaf:name` (the IRI itself is
  used if it has no `schema:name`).
  Otherwise, the original value is used as `foaf:name`.

- `dcat:theme`

  Each original theme is replaced by its `schema:sameAs` values and, if it
  is `schema:supersededBy` another theme, by the `schema:sameAs` values of
  that theme.
  Themes without such a value are dropped.

- `dcterms:relation`

  Populated from `dcterms:license`, output as a resource with the
  `rdfs:label` `legal_basis`, followed by the original `dcterms:relation`
  values (with their `rdfs:label`, for IRIs).

  TODO: define valid values for license

- `dcterms:accrualPeriodicity`

  Supports both DC (http://purl.org/cld/freq/) and EU
  (http://publications.europa.eu/ontology/euvoc#Frequency) frequencies.
  DC frequencies are transformed into EU ones.
  Only values starting with `http://publications.europa.eu/resource/authority/frequency/`
  are kept (after this transformation); other values are dropped.

- `dcat:distribution`

  Populated from `schema:workExample`.
  Only takes work examples with a `schema:encodingFormat` into account.
  Each distribution is built in the following way, from the properties of the work example:

  - its IRI is the value of `schema:url`
  - `dcterms:issued` populated from **the dataset's** `dcterms:issued`
  - `dcat:mediaType` populated from `schema:encodingFormat`
  - `dcat:accessURL` populated from `schema:url`
  - `dcterms:title` populated from `schema:name`
  - `dcterms:license` populated from `schema:identifier` of **the dataset's** `dcterms:rights`
  - `dcterms:format` populated from `schema:encodingFormat`, with the following mapping:
    - `text/html` -> `http://publications.europa.eu/resource/authority/file-type/HTML`
    - `application/sparql-query` -> `http://publications.europa.eu/resource/authority/file-type/SPARQLQ`
    - other -> `https://www.iana.org/assignments/media-types/<encoding format>`

  The original `dcat:distribution` values of the dataset are added after
  them, with all their properties (except `rdf:type`) copied as-is.
  They get the IRI `<dataset IRI>/distribution/<n>`, where `n` starts at 1,
  and, unless the original distribution already has them, the following properties:

  - `dcterms:issued` and `dcterms:modified` populated from **the dataset's** ones
  - `dcterms:license` populated like above

## Usage

This should be used as a Trifid plugin.

The following options are supported:

- `endpointUrl`: URL to the SPARQL endpoint.
  A relative URL is resolved against the Trifid instance, from its listener configuration (`server.listener.host` and the port it listens on), never against the `Host` or `X-Forwarded-Host` header of the request.
  A root-relative path, such as `/query`, points at a route of the instance, under `server.subpath`.
  Defaults to `/query`.
- `user`: User to connect to the SPARQL endpoint
- `password`: Password to connect to the SPARQL endpoint

By default, the plugin is mounted on `/ckan` and accepts `GET` requests.

Configuring Trifid to use `@zazuko/trifid-plugin-ckan` is easy, just add the following in your configuration file:

```yaml
plugins:
  # …other plugins

  ckan:
    module: "@zazuko/trifid-plugin-ckan"
    paths: /ckan
    config:
      endpointUrl: https://some-custom-endpoint/
      # user: root
      # password: super-secret
```

and update the `config` fields with correct informations.

Do not forget to add it to your Node dependencies:

```sh
npm install @zazuko/trifid-plugin-ckan
```

With this configuration, the service will be exposed at `/ckan` and will require the `organization` query parameter, like this: `/ckan?organization=…`.
Its value must be the full IRI of the organization, as used as `dcterms:creator` of its datasets, for example `/ckan?organization=https://register.ld.admin.ch/opendataswiss/org/bundesamt-fur-landwirtschaft-blw`.
A request without this parameter gets a `400` response, and so does a request where it is given more than once, or where it is not an absolute IRI, or contains a character that IRIs cannot contain (`<`, `>`, `"`, `{`, `}`, `|`, `^`, `` ` ``, `\`, a space or a control character).

The response is an RDF/XML document (`application/rdf+xml`).
