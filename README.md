# Trifid

<img src="https://cdn.jsdelivr.net/gh/zazuko/trifid@main/logo.svg" width="140px" height="140px" align="right" alt="Trifid-ld Logo"/>

## What is Trifid?

It's a Web server specialized in Linked Data.

The main functionalities of Trifid are:

### Dereference Linked data entities

Providing different serializations using content-negotiation of entities in a file or queried using a SPARQL endpoint.
The serializations include HTML rendering based on customizable templates.

### Using a SPARQL endpoint

If a SPARQL endpoint is the source of the RDF data, some additional plugins are enabled by default.

- [SPARQL Proxy](./packages/sparql-proxy/): Public access to the configured store.
- [YASGUI](./packages/yasgui/): UI to write, execute, and analyze SPARQL queries.
- [Graph Explorer](./packages/graph-explorer/): UI to explore the data in a graph view
- [SPEX](./packages/spex/): Introspects the data on the endpoint and shows the data model

### Further use

This server can also be extended with plugins, depending on the use case of the deployment.

#### Examples

- [CKAN harvester endpoint](./packages/ckan/)
- [IIIF Trifid plugin](./packages/iiif/)

## Who Uses Trifid?

Trifid is open source and meant to work out of the box for data publishers.
Most users will use only the main features.
We, or people that dive deeper into the code, maintain and develop instances with additional plugins.

### Installations

Example resources using Trifid:

- Customized for one gov entity in Switzerland: https://ld.geo.admin.ch/boundaries/municipality/296

## Trifid objectives

The main [trifid](https://github.com/zazuko/trifid) package provides some default plugins:

- Handlers to read RDF data from the file system and SPARQL endpoints
- The [handlebars](https://handlebarsjs.com/) template engine
- A HTML renderer for the RDF data
- The plugins mentioned [here](#using-a-sparql-endpoint)

## Documentation

- See the [Configuration](#configuration) section below for the options of the configuration file.
- See the [Template](#template) section for the page layout, and the variables and helpers of the templates.
- See [Writing a plugin](#writing-a-plugin) to extend Trifid with your own plugins.
- Each plugin is documented in the README of its package, see the [list of packages](#monorepo).

## Trifid Core

Trifid Core contains the HTTP server component and a configuration system to load plugins.
Usually, it's not required to use the Trifid Core package.
The main [trifid](https://github.com/zazuko/trifid) package provides an opinionated setup that works for most use cases.

## Installation

Trifid is a [Node.js](http://nodejs.org/)-based application.
To install and run it, you will need to install [Node.js](http://nodejs.org/) on your system.

Install the npm package:

```sh
npm install -g trifid
```

## Usage

Without a configuration file, Trifid uses the default configuration, [`instances/docker-sparql/config.yaml`](./packages/trifid/instances/docker-sparql/config.yaml).
It serves the data of a SPARQL endpoint, whose URL it reads from the `SPARQL_ENDPOINT_URL` environment variable.
The URL is required: without it, the server does not start.

To start the server with the default configuration, give the URL of your SPARQL endpoint:

```sh
npx trifid --sparql-endpoint-url=http://localhost:3030/sparql
```

Setting the environment variable instead of the parameter is equivalent:

```sh
SPARQL_ENDPOINT_URL=http://localhost:3030/sparql npx trifid
```

To use your own configuration file, pass it with `--config` (see [Configuration](#configuration)).

### Parameters

The following parameters are available:

- `-c` or `--config`: Expects a path to a config as value, which will be used by Trifid (default: the value of the `TRIFID_CONFIG` environment variable, or [`instances/docker-sparql/config.yaml`](./packages/trifid/instances/docker-sparql/config.yaml))
- `-p` or `--port`: Expects a port number as value, from `0` to `65535`, which will be used by the HTTP listener of Trifid; `0` picks a free port
- `--sparql-endpoint-url`: Expects a SPARQL HTTP query interface URL value.
  It sets the `SPARQL_ENDPOINT_URL` environment variable, so it only has an effect with configurations that read that variable (`env:SPARQL_ENDPOINT_URL`), such as the default one.
- `--dataset-base-url`: Expects a Base URL value, which will be used to translate the request URLs

## Configuration

Trifid uses YAML or JSON configuration files.
A configuration file can contain the following top-level properties, all optional:

- `extends`: other configuration files to use as base
- `server`: the HTTP server
- `globals`: values shared by all plugins
- `plugins`: the plugins to load
- `template`: the page layout

Trifid checks each configuration file when it starts, and does not start if one is invalid:

- any other top-level property is rejected, as well as unknown keys in `server`, `server.listener` and the plugin entries;
- the values must have the right type, for example a plugin `order` must be a number, `0` or more.

A top-level `$schema` property is accepted too, so that editors can validate the file.
The JSON schema of the configuration is published with `trifid-core`, as `lib/config/schema.json`.
In a JSON file:

```json
{
  "$schema": "https://cdn.jsdelivr.net/npm/trifid-core/lib/config/schema.json"
}
```

In a YAML file, editors that use the YAML language server read it from a comment:

```yaml
# yaml-language-server: $schema=https://cdn.jsdelivr.net/npm/trifid-core/lib/config/schema.json
```

A local path works as well, such as `./node_modules/trifid-core/lib/config/schema.json`.

### Extending other configuration files

One configuration file can use other files as base, listed in the `extends` property:

```yaml
extends:
  - ./base.yaml
```

`extends` is a list, so a file can extend several files.
Relative paths are resolved from the directory of the configuration file, or from the current working directory for a configuration given as an object to `trifid-core`.
Values set in the file itself override the values from the files it extends.
When several files are listed, a later file overrides an earlier one.

The `globals`, `server` and `template` blocks are merged deeply, so the file only needs to set the values it changes.
Lists are values as a whole: a list replaces the list of the extended files, instead of being merged with it.
Plugins are merged by name instead: a plugin entry replaces the entry with the same name as a whole.
To change a single option of a plugin, repeat the whole entry, including `module`:

```yaml
extends:
  - ./base.yaml

plugins:
  entity-renderer:
    module: "@zazuko/trifid-entity-renderer"
    config:
      followRedirects: true
```

### Server

The `server` block configures the HTTP server.
Here are its options with their default values:

```yaml
server:
  listener:
    host: 0.0.0.0
    port: 8080
  logLevel: info
  logFormat: pretty
  subpath: /
  options: {}
```

| Option                 | Default   | Description                                                                                      |
| ---------------------- | --------- | ------------------------------------------------------------------------------------------------ |
| `server.listener.host` | `0.0.0.0` | Address the server listens on                                                                    |
| `server.listener.port` | `8080`    | Port the server listens on; a string such as `env:PORT` is accepted, and `0` picks a free port   |
| `server.logLevel`      | `info`    | Log level, see [Debugging](#debugging)                                                           |
| `server.logFormat`     | `pretty`  | `pretty` for human-readable logs, `json` for one JSON object per line                            |
| `server.subpath`       | `/`       | Path under which the instance is served, see [Serving under a subpath](#serving-under-a-subpath) |
| `server.cors`          | `true`    | Cross-Origin Resource Sharing, see [CORS](#cors)                                                 |
| `server.options`       | `{}`      | Options passed to the [Fastify](https://fastify.dev/docs/latest/Reference/Server/) server        |

Trifid creates the Fastify server with `trustProxy: true`, `logger: false` (Trifid logs with its own logger, see [Debugging](#debugging)), and a `bodyLimit` of 25 MiB (`26214400` bytes), so that large SPARQL queries can be sent in a request body.
Values set in `server.options` override them.

Trifid compresses its responses, with an encoding that the client accepts (such as gzip or Brotli), but does not decompress the request bodies: a body sent with a `Content-Encoding` header is read as it is, so a small compressed body cannot inflate to a large one.

#### CORS

By default, the pages of any origin can read the responses of Trifid, without credentials: the responses have an `Access-Control-Allow-Origin: *` header, and the browsers send no cookies with these requests.

Use `server.cors` to change this:

```yaml
server:
  # Only these origins can read the responses, and the browsers send their cookies
  cors:
    origins:
      - https://app.example.com
      - http://localhost:3000
    credentials: true
```

| Option                    | Default | Description                                                                                                                    |
| ------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `server.cors`             | `true`  | `false` disables CORS: no CORS header is sent, so the pages of other origins cannot read the responses                         |
| `server.cors.origins`     | `*`     | The origins (such as `https://example.com`) that can read the responses; a string can list several origins separated by commas |
| `server.cors.credentials` | `false` | Send `Access-Control-Allow-Credentials: true`, so that the browsers send cookies and authorization with the requests           |

`server.cors.credentials` needs a list of origins, without `*`: Trifid does not start otherwise.
An origin is a scheme, a host and an optional port, without any path.

### Globals

The `globals` block holds values shared by all plugins.
It is merged deeply into the `config` of every plugin; values set in the `config` of a plugin take precedence, and a list replaces the global one.

```yaml
globals:
  datasetBaseUrl: https://example.com/
  endpoints:
    default:
      url: /query
```

`globals.datasetBaseUrl` is the base of the IRIs of the data, when it differs from the URL the instance is served from.
For example, with `datasetBaseUrl: https://example.com/`, the instance can serve `https://example.com/path/resource` from `http://localhost:8080/path/resource`.
The entity renderer then rewrites the IRIs automatically, while the SPARQL proxy only rewrites them when its `rewrite` option enables it; see the README of each plugin.

`globals.endpoints` configures the SPARQL endpoints that plugins, such as the entity renderer, query.
Each endpoint has a name and a `url`.
Plugins query the `default` endpoint unless they select another one by name.
A root-relative URL, such as `/query`, points at a route of the instance itself (for example the SPARQL proxy or the fetch handler), under `server.subpath`.
An endpoint without a `url` stops the instance from starting.

An endpoint can also set how the queries are sent to it, with `operation`, as in the SPARQL protocol:

- `get` (by default): in the query string of a `GET` request;
- `postUrlencoded`: in a `POST` request, as an `application/x-www-form-urlencoded` form;
- `postDirect`: in a `POST` request, as an `application/sparql-query` body.

Any other value stops the instance from starting.

```yaml
globals:
  endpoints:
    default:
      url: https://example.com/query
      operation: postUrlencoded
```

`POST` requests keep long queries out of the URL, which servers and proxies limit in length, but HTTP caches usually only cache `GET` requests.

The other options of an endpoint are given to the [`sparql-http-client`](https://github.com/rdf-ext/sparql-http-client) client that sends the queries:

- `user` and `password`: the credentials, sent with HTTP basic authentication (both are required);
- `headers`: headers sent with every query, by name;
- `parameters`: parameters sent with every query, next to the `query` parameter, by name.

```yaml
globals:
  endpoints:
    default:
      url: https://example.com/query
      user: env:SPARQL_ENDPOINT_USERNAME
      password: env:SPARQL_ENDPOINT_PASSWORD
      headers:
        X-Custom-Header: CustomValue
```

The headers given to a single query, such as the `Accept` header of the entity renderer, win over the configured ones.

The `query` function given to plugins accepts a `signal` option to abort a query.
Give it the signal of `getRequestSignal`, exported by `trifid-core`, which aborts when the client goes away before the response is complete, so that the endpoint stops running a query whose result nobody will read:

```js
import { getRequestSignal } from 'trifid-core';

const result = await query('ASK { ?s ?p ?o }', { ask: true, signal: getRequestSignal(request) });
```

An aborted query rejects with an `AbortError`, or its response stream fails with it.
Prefer it to `request.signal`: Fastify aborts that one as soon as the body of a `POST` request has been read, while the client is still waiting.

It also accepts an `operation` option, with the same values, to send one query differently from the others, such as a query with a long `VALUES` list:

```js
const response = await query(constructQuery, { operation: 'postUrlencoded' });
```

A plugin that queries an endpoint of its own should resolve a relative URL against `getInstanceUrl()`, given to plugins, as `query` does.
It gives the URL of the instance, with its subpath (such as `http://0.0.0.0:8080/`), from the listener configuration and the port the instance listens on.
The URL of the request is not suitable: its host comes from the `Host` or `X-Forwarded-Host` header, which the client controls, so the query (and its credentials) could be sent to any server.

An IRI that comes from a request should go through `isSafeIri`, exported by `trifid-core`, before it is put in a query.
It tells whether a value is an absolute IRI without any of the characters that could end it and change the query (`<`, `>`, `"`, `{`, `}`, `|`, `^`, `` ` ``, `\`, a space or a control character).

`globals.languages` configures the languages of the instance, see [Language selection](#language-selection).

### Plugins

The `plugins` block lists the plugins to load, by name.
Each entry supports the following keys:

```yaml
plugins:
  yasgui:
    module: trifid-plugin-yasgui
    paths:
      - /sparql
      - /sparql/
    methods: GET
    hosts: example.com
    order: 100
    config: {}
```

| Key       | Description                                                                                                                  |
| --------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `module`  | Required. The module to load: a package name, a module of a package (such as `trifid-core/plugins/view.js`), or a local path |
| `paths`   | Path or list of paths the plugin is mounted on, under `server.subpath`; defaults to the paths set by the plugin              |
| `methods` | HTTP method or list of methods the routes answer to; defaults to the methods set by the plugin                               |
| `hosts`   | Host or list of hosts the routes answer to; by default, the routes answer to any host                                        |
| `order`   | Plugins are loaded by ascending `order` (default: `100`)                                                                     |
| `config`  | Configuration of the plugin, see the documentation of each plugin; the [`globals`](#globals) are merged into it              |

A local `module` path starts with `.` or `/`; relative paths are resolved from the current working directory.
Use `file:` (see [Configuration values](#configuration-values)) to resolve it from the directory of the configuration file instead.

To disable a plugin set by an extended configuration file, or a built-in plugin such as `health` (see [Health check](#health-check)), set it to `null`:

```yaml
plugins:
  health: null
```

#### Built-in plugins

Trifid Core provides some generic plugins:

| Module                            | Description                                                                   | `config` options                                                                                                                                                     |
| --------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trifid-core/plugins/view.js`     | Renders a Handlebars template inside the page layout                          | `path` (required): the template file; `context`: variables given to the template; `options`: options of the page layout, such as `title` (see [Template](#template)) |
| `trifid-core/plugins/static.js`   | Serves the files of a directory; without `paths`, they are served at the root | `directory` (required): the directory to serve; `dotfiles`: how to handle files and directories whose name starts with a dot, `allow`, `deny` or `ignore` (default)  |
| `trifid-core/plugins/redirect.js` | Redirects the requests                                                        | `target` (required): the URL to redirect to, used as given: a path must include `server.subpath`                                                                     |
| `trifid-core/plugins/throw.js`    | Answers every request with an error, to test the error handling               | `message`: the error message                                                                                                                                         |

For example:

```yaml
plugins:
  welcome:
    module: trifid-core/plugins/view.js
    paths: /
    config:
      path: file:welcome.hbs

  static-assets:
    module: trifid-core/plugins/static.js
    paths: /static-assets
    config:
      directory: file:static
```

### Template

The `template` block configures the page layout used to render HTML pages.

```yaml
template:
  title: My dataset
  files:
    header: file:templates/header.hbs
  partials:
    my-partial: file:templates/my-partial.hbs
  styles:
    - /static-assets/style.css
  scripts:
    - /static-assets/script.js
```

| Option          | Default            | Description                                                                                                                                           |
| --------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `files`         | Trifid's templates | Handlebars templates of the layout: `main` (the page), `header` and `footer`; any other entry is rendered too and available as `{{{name}}}` in `main` |
| `partials`      | `{}`               | Handlebars partials, by name, usable as `{{> name}}` in the templates                                                                                 |
| `title`         | `Trifid`           | Title of the pages                                                                                                                                    |
| `styles`        | `[]`               | URLs of style sheets added to every page                                                                                                              |
| `scripts`       | `[]`               | URLs of scripts added to every page                                                                                                                   |
| `disableHeader` | `false`            | Hide the header                                                                                                                                       |
| `disableFooter` | `false`            | Hide the footer                                                                                                                                       |

Other values of the `template` block are available as variables in the templates of the layout.

The URLs of `styles` and `scripts` are written in the pages as given.
With a [subpath](#serving-under-a-subpath), a path must include it, such as `/SUBPATH/static-assets/style.css`.

A page can set its own layout options, such as the `options` of the `trifid-core/plugins/view.js` plugin, or the last argument of the `render` function given to the plugins.
They override the values of the `template` block, except `styles` and `scripts`: the URLs of the page are added after the ones of every page, once each.

#### Variables and helpers of the templates

Besides the variables given by the plugin that renders the page, every template gets:

- `subpath`: the subpath of the instance, see [Using the subpath in templates](#using-the-subpath-in-templates);
- `session`: the values of the current request, such as `session.currentLanguage` (see [Language selection](#language-selection));
- `locals`: the values that plugins share with `server.locals` (see [Writing a plugin](#writing-a-plugin)).

On top of the built-in helpers of Handlebars, Trifid adds `ifEquals`, which renders its block when its two arguments are equal (`===`), and its `{{else}}` block otherwise:

```handlebars
{{#ifEquals session.currentLanguage "fr"}}
  Bonjour
{{else}}
  Hello
{{/ifEquals}}
```

It also adds `parseJson`, which parses a JSON string, so that a template can read its values, such as the `jsonld` variable of the [entity renderer](./packages/entity-renderer/README.md#define-your-own-csstemplate).
A key that is not a simple name, such as an IRI or `@id`, is written between square brackets:

```handlebars
{{#with (parseJson jsonld)}}
  <h1>{{this.[http://purl.org/dc/terms/title]}}</h1>
{{/with}}
```

A missing or empty value gives nothing, and renders the `{{else}}` block of `{{#with}}`.
Invalid JSON is an error, and the page is not rendered.

Plugins can add their own helpers with `registerTemplateHelper`.

### Configuration values

String values in `server`, `globals`, `plugins` and `template` can start with one of the following prefixes:

- `env:NAME`: the value of the `NAME` environment variable.
  If the variable is not set, the value is an empty string and Trifid prints a warning.
- `file:PATH`: `PATH` resolved from the directory of the configuration file, or from the current working directory for a configuration given as an object to `trifid-core`.
- `cwd:PATH`: `PATH` resolved from the current working directory.

Absolute paths are kept as they are.
Paths given without a prefix are used as they are, so relative paths depend on the directory Trifid is started from.
`file:` and `cwd:` can also be used in `extends`.

```yaml
server:
  listener:
    port: env:PORT

plugins:
  static-assets:
    module: trifid-core/plugins/static.js
    paths: /static-assets
    config:
      directory: file:static
```

### Examples

#### Big Bang Theory dataset

If you use [`instances/tbbt/config.yaml`](./packages/trifid/instances/tbbt/config.yaml) as a base configuration, you will get a server that serves the [Big Bang Theory dataset](https://github.com/zazuko/tbbt-ld).

It will load the triples from the following remote file: https://raw.githubusercontent.com/zazuko/tbbt-ld/master/dist/tbbt.nq.

You will then be able to access its content, e.g. [Amy Farrah Fowler](http://localhost:8080/data/person/amy-farrah-fowler).

This is a good starting point to understand how dereferencing works.

#### SPARQL configuration

For production systems, we recommend data access via the [SPARQL 1.1 Protocol](http://www.w3.org/TR/sparql11-protocol/) interface.
[`instances/docker-sparql/config.yaml`](./packages/trifid/instances/docker-sparql/config.yaml) can be used as base configuration.

##### SPARQL endpoint with self-signed certificate

Sometimes SPARQL endpoints are running on TLS/SSL but provide an incomplete configuration or a self-signed certificate.
In that case, one can disable strict certificate checking by setting the environment variable `NODE_TLS_REJECT_UNAUTHORIZED`.

For example:

```sh
export NODE_TLS_REJECT_UNAUTHORIZED=0
```

### Serving under a subpath

By default Trifid is served at the root of a domain.
If you already serve other things on that domain, Trifid can be mounted under a subpath instead by setting `server.subpath`:

```yaml
server:
  subpath: /SUBPATH
```

With that configuration, a resource whose IRI is `http://example.org/path/resource` is served as `https://example.com/SUBPATH/path/resource` instead of `https://example.com/path/resource`.

The subpath applies to everything the instance exposes: plugin routes, static assets, the templates, and the IRI rewriting.
The URLs that the configuration gives to the browser are used as given, and must include the subpath: the `styles` and `scripts` of the [`template`](#template) block, and the `target` of the redirect plugin.

A `GET` request to the subpath without its trailing slash, such as `/SUBPATH`, is redirected to `/SUBPATH/`, keeping its query string.
Endpoint URLs that are configured as root-relative paths (such as `url: /query`) keep pointing at the instance, so they resolve under the subpath as well and do not need to be changed.

The default value is `/`, which keeps the historical behaviour, so existing configurations are unaffected.

#### Using the subpath in templates

The subpath is exposed to the template engine as the `subpath` variable.
It always ends with a slash (and is simply `/` when no subpath is configured), so assets can be referenced by interpolating it directly:

```handlebars
<link rel="stylesheet" href="{{subpath}}static/core/style.css" />
<a href="{{subpath}}">Home</a>
```

Plugins that serve their own static files can prefix them using the `joinSubpath` helper exported by `trifid-core`:

```js
import { joinSubpath } from 'trifid-core';

const factory = async (trifid) => {
  const { server, subpath } = trifid;

  server.register(fastifyStatic, {
    root: someDirectory,
    prefix: joinSubpath(subpath, '/my-plugin/static/'),
  });
};
```

Values given to an inline script of a template should go through the `serializeForScript` helper exported by `trifid-core`, and be inserted with triple braces.
It serializes a value as JSON, and escapes the characters that could end the script or a string (`<`, `>`, `&`, `'`, and the U+2028 and U+2029 line separators):

```js
import { joinSubpath, serializeForScript } from 'trifid-core';

// In the route handler of a plugin, with `render` and `subpath` from the plugin argument
const content = await render(request, template, {
  options: serializeForScript({ endpointUrl: joinSubpath(subpath, '/query') }),
});
```

```handlebars
<script>
  const options = {{{ options }}};
  // Resolve URLs in the browser: on the server, the host comes from the `Host` header, which the client controls
  options.endpointUrl = new URL(options.endpointUrl, window.location.href).href;
</script>
```

## Language selection

Trifid selects a language for each request, among the languages of the instance:

1. the `lang` query parameter, added to any URL (for example `?lang=fr`); the choice is stored in an `i18n` cookie for 30 days, with `Path=/`, even under a subpath;
2. otherwise, the language stored in the `i18n` cookie;
3. otherwise, the language of the browser: the best supported language of the `Accept-Language` header, where `fr-CH` matches `fr`;
4. otherwise, the default language.

The languages are set with `globals.languages`:

```yaml
globals:
  languages:
    default: en
    supported:
      - en
      - fr
      - de
      - it
```

| Option      | Default                  | Description                                                               |
| ----------- | ------------------------ | ------------------------------------------------------------------------- |
| `supported` | `[en, fr, de, it]`       | The languages that can be selected; any other language is ignored         |
| `default`   | the first of `supported` | The language of the requests that ask for none of the supported languages |

The languages are matched whatever their case.
An invalid `globals.languages`, such as an empty `supported` list or a `default` that is not in it, stops the instance from starting.
As the pages can depend on the `Accept-Language` header, the HTML responses have a `Vary: Accept-Language` header, so that a cache keeps a page for each language.

Plugins such as the entity renderer and the i18n plugin use the selected language.
Templates can read it as `session.currentLanguage`, and plugins with `request.session.get('currentLanguage')`.
The session also gives `defaultLanguage`, `supportedLanguages`, and `languageSource`, which says where the language comes from: `query`, `cookie`, `header` or `default`.

## Errors

Unless a plugin answers them itself, the errors of the requests are answered as follows:

- A client error (a `4xx` status) keeps its status, with its standard reason phrase as a `text/plain` body.
  For example, a request body that cannot be parsed gets `400 Bad Request`, and a body larger than the `bodyLimit` (see [Server](#server)) gets `413 Payload Too Large`.
- Any other error gets `500 Internal Server Error`.
  Its details are only logged, and not sent to the client.
- A path that no plugin answers gets a `404`, in the format negotiated with the `Accept` header of the request:
  plain text (`Not Found`), JSON (`{"success":false,"message":"Not found","status":404}`), or an HTML page.
  Plain text is preferred, so `Accept: */*` gets plain text.

## Writing a plugin

A plugin is a module whose default export is an `async` function, the factory of the plugin.
Trifid calls it once, when it starts, with an object that has the following fields (the `TrifidPluginArgument` type of `trifid-core`):

| Field                    | Description                                                                                                                               |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `config`                 | The `config` of the plugin entry, with the [`globals`](#globals) merged into it                                                           |
| `logger`                 | A [pino](https://getpino.io/) logger, named after the plugin                                                                              |
| `server`                 | The [Fastify](https://fastify.dev/) server, to add hooks, routes or Fastify plugins                                                       |
| `render`                 | `render(request, templatePath, context, options)` renders a Handlebars template inside the page layout, and resolves to the HTML          |
| `query`                  | `query(query, options)` runs a SPARQL query on an endpoint of [`globals.endpoints`](#globals), the `default` one unless `endpoint` is set |
| `notFound`               | `notFound(request, reply)` answers with the `404` of Trifid (see [Errors](#errors))                                                       |
| `registerTemplateHelper` | `registerTemplateHelper(name, fn)` adds a Handlebars helper                                                                               |
| `trifidEvents`           | An event emitter, that emits `ready`, `listen` and `close` when the server is ready, listens, and closes                                  |
| `subpath`                | The [subpath](#serving-under-a-subpath) of the instance, which always starts and ends with `/`                                            |
| `getInstanceUrl`         | `getInstanceUrl()` gives the URL of the instance, with its subpath, from the listener configuration: resolve relative endpoint URLs against it |
| `paths`                  | The `paths` of the plugin entry, as a list (empty if not configured)                                                                      |
| `methods`                | The `methods` of the plugin entry, as a list (empty if not configured)                                                                    |
| `hosts`                  | The `hosts` of the plugin entry, as a list (empty if not configured)                                                                      |

The factory can return an object with these functions:

- `defaultConfiguration`: an `async` function that returns the default `paths`, `methods` and `hosts` of the plugin.
  The ones of the plugin entry win over them.
- `routeHandler`: an `async` function that returns the Fastify route handler of the plugin.
  Trifid mounts it on each path, under the subpath, for the methods and hosts of the plugin.

A route is only mounted with at least one path and one method: a plugin without `methods`, neither in its entry nor in its `defaultConfiguration`, answers nothing.
The factory can also return nothing, and only use `server`, for example to add hooks.

For example, this plugin answers `/hello` with a message and the language of the request:

```js
// hello.js
const factory = async (trifid) => {
  const { config, logger, server } = trifid;
  const message = typeof config.message === 'string' ? config.message : 'Hello';

  // Shared with the other plugins, and with the templates as `locals.greeting`
  server.locals.set('greeting', message);

  return {
    defaultConfiguration: async () => ({
      paths: ['/hello'],
      methods: ['GET'],
    }),
    routeHandler: async () => async (request, reply) => {
      logger.debug(`answering ${request.url}`);
      const language = request.session.get('currentLanguage');
      reply.type('text/plain').send(`${message} (${language})\n`);
      return reply;
    },
  };
};

export default factory;
```

```yaml
plugins:
  hello:
    module: file:hello.js
    config:
      message: Bonjour
```

With this configuration, `/hello?lang=fr` answers `Bonjour (fr)`.

- `server.locals` is a `Map` shared by all the plugins; its entries are available in the templates as `locals`.
- `request.session` is a `Map` for each request; its entries are available in the templates as `session`.
- In TypeScript, type the factory with `import type { TrifidPlugin } from 'trifid-core'`.
- `trifid-core/test` gives helpers to test a plugin, see [Testing plugins](./packages/core/README.md#testing-plugins).

Trifid Core loads some plugins of its own, with these names: `health` (the [health check](#health-check)), `templateStaticFiles`, `robotoFont` and `playfairDisplayFont` (the files of the page layout), and `locals` (the [language selection](#language-selection)).
A configured plugin with one of these names replaces the built-in one, so give your plugins other names.

## Production Best Practices

Note that it is not recommended to run Node applications on [well-known ports](http://en.wikipedia.org/wiki/List_of_TCP_and_UDP_port_numbers#Well-known_ports) (< 1024).
You should use a reverse proxy instead.

### Using with Docker

Trifid can be installed using Docker.
With this method, you only need to have Docker installed.
See https://docs.docker.com/installation/ for installation instructions for your platform.

```sh
docker run --rm -it -p 8080:8080 -e SPARQL_ENDPOINT_URL=https://example.com/query ghcr.io/zazuko/trifid
```

The default configuration requires `SPARQL_ENDPOINT_URL`: without it, the container does not start.

#### Trifid environment variables

You can use the following environment variables:

- `TRIFID_CONFIG`: the configuration file to use (default value: [`instances/docker-sparql/config.yaml`](./packages/trifid/instances/docker-sparql/config.yaml), which enable the following environment variables)
- `SPARQL_ENDPOINT_URL`: the SPARQL endpoint URL to use (required)
- `DATASET_BASE_URL`: the base URL of the dataset, to enable rewriting.
  When it is set, the entity renderer rewrites the IRIs automatically.
  The SPARQL proxy (`/query`) only rewrites the requests that ask for it with `?rewrite=true`.
- `SPARQL_ENDPOINT_USERNAME`: the user to use to authenticate against the SPARQL endpoint
- `SPARQL_ENDPOINT_PASSWORD`: the password to use to authenticate against the SPARQL endpoint

If you want to use a file that contains your triples instead of a SPARQL endpoint, you can set `TRIFID_CONFIG` to [`instances/docker-fetch/config.yaml`](./packages/trifid/instances/docker-fetch/config.yaml), and you will be able to use the following environment variables to configure your instance:

- `FETCH_HANDLER_FILE`: the file to use to fetch the data (default value: `https://raw.githubusercontent.com/zazuko/tbbt-ld/master/dist/tbbt.nt`)
- `FETCH_HANDLER_FILE_TYPE`: the type of the file to use to fetch the data (default value: `application/n-triples`)
- `DATASET_BASE_URL`: the base URL of the dataset; when it is set, the entity renderer rewrites the IRIs automatically

#### Using your own configuration file

To use your own configuration file, mount it in the container, and give its path in `TRIFID_CONFIG`:

```sh
docker run --rm -it -p 8080:8080 \
  -v "$(pwd)/config.yaml:/config/config.yaml:ro" \
  -e TRIFID_CONFIG=/config/config.yaml \
  ghcr.io/zazuko/trifid
```

The `file:` paths of the configuration are resolved from the directory of the file, so mount the directory instead if the configuration uses other files, such as templates.
The plugins that come with Trifid can be used by their name, like `@zazuko/trifid-entity-renderer`.

### Health check

Trifid answers `GET /healthz` (under `server.subpath`) with `200` and the body `OK`, followed by a line break (`OK\n`, as `text/plain`).
Use it for the health checks of your container orchestrator or load balancer.

### Stopping the server

On `SIGTERM` or `SIGINT`, the `trifid` and `trifid-core` commands stop gracefully: they stop accepting new requests, wait for the requests in progress, run the `close` handlers of the plugins, send the pending telemetry (see [OpenTelemetry](#opentelemetry)), and exit with the code `0`.
If the requests in progress are not done within 10 seconds, or if a second signal arrives, they exit with the code `1` instead.

An application that uses `trifid-core` as a library handles the signals itself: importing it installs no signal handler.
It can call `closeOnSignals(server)`, exported by `trifid-core`, to get the same behaviour, or close the server and then call `shutdownTelemetry()` in its own handler:

```js
import trifid, { shutdownTelemetry } from 'trifid-core';

const instance = await trifid(config);
const server = await instance.start();

process.once('SIGTERM', async () => {
  await server.close();
  await shutdownTelemetry();
  // …
});
```

### Reverse Proxy

If you run Trifid behind a reverse proxy, the proxy must set the `X-Forwarded-Host` and `X-Forwarded-Proto` header fields.
Trifid builds the URLs of the requested resources from them, so without `X-Forwarded-Proto` an instance served over HTTPS sees its URLs as `http://` ones.

As any client can send these header fields, Trifid checks them: the protocol must be `http` or `https`, and the host a DNS name, an IPv4 address or an IPv6 address in brackets, with an optional port.
Otherwise, Trifid uses the protocol of the connection, and the `Host` header if it is valid, or else the address and the port the request came in on.

If the proxy serves Trifid under a subpath rather than at the root of the domain, configure that subpath with [`server.subpath`](#serving-under-a-subpath) and forward the requests with the prefix intact.

## Debugging

The log level can be configured by using the `server.logLevel` property (default: `info`).
Supported log levels are: `fatal`, `error`, `warn`, `info`, `debug`, `trace` and `silent`.

A request that fails with a server error (answered with a `500`) is logged at the `error` level, with the method, the URL and the error.
A request that fails with a client error, such as a body that is too large or that cannot be parsed, is logged at the `debug` level.

### OpenTelemetry

Trifid can send traces and metrics to an [OpenTelemetry](https://opentelemetry.io/) collector, using OTLP over HTTP.
Telemetry only starts when one of the following environment variables is set:

- `OTEL_EXPORTER_OTLP_ENDPOINT`: the base URL of the collector, used for traces and metrics
- `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`: the URL to send the traces to
- `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT`: the URL to send the metrics to

The following environment variables are also read:

- `OTEL_SDK_DISABLED`: set it to `true` to disable telemetry, even if an endpoint is set
- `OTEL_METRIC_EXPORT_INTERVAL`: the interval between two exports of the metrics, in milliseconds (default: `30000`)
- `OTEL_SERVICE_NAME`: the name of the service in the traces and metrics (default: `trifid`)

The other standard `OTEL_EXPORTER_OTLP_*` variables, such as `OTEL_EXPORTER_OTLP_HEADERS`, are read by the OpenTelemetry exporters.

## Monorepo

To improve the maintainability of the whole project, we decided to use a monorepo architecture.

Here is the list of all packages that are maintained here:

| Package                                                          | Latest version                                                                                                              |                                   |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| [`trifid`](./packages/trifid)                                    | [![](https://badge.fury.io/js/trifid.svg)](https://npm.im/trifid)                                                           | Bundle with commonly used plugins |
| [`trifid-core`](./packages/core)                                 | [![](https://badge.fury.io/js/trifid-core.svg)](https://npm.im/trifid-core)                                                 | Core package                      |
| [`@zazuko/trifid-entity-renderer`](./packages/entity-renderer)   | [![](https://badge.fury.io/js/@zazuko%2Ftrifid-entity-renderer.svg)](https://npm.im/@zazuko/trifid-entity-renderer)         | Entity renderer                   |
| [`trifid-plugin-graph-explorer`](./packages/graph-explorer)      | [![](https://badge.fury.io/js/trifid-plugin-graph-explorer.svg)](https://npm.im/trifid-plugin-graph-explorer)               | Graph Explorer plugin             |
| [`@zazuko/trifid-plugin-ckan`](./packages/ckan)                  | [![](https://badge.fury.io/js/@zazuko%2Ftrifid-plugin-ckan.svg)](https://npm.im/@zazuko/trifid-plugin-ckan)                 | CKAN harvester endpoint           |
| [`trifid-handler-fetch`](./packages/handler-fetch)               | [![](https://badge.fury.io/js/trifid-handler-fetch.svg)](https://npm.im/trifid-handler-fetch)                               | Fetch handler for Trifid          |
| [`trifid-plugin-i18n`](./packages/i18n)                          | [![](https://badge.fury.io/js/trifid-plugin-i18n.svg)](https://npm.im/trifid-plugin-i18n)                                   | i18n support for Trifid           |
| [`@zazuko/trifid-plugin-iiif`](./packages/iiif)                  | [![](https://badge.fury.io/js/@zazuko%2Ftrifid-plugin-iiif.svg)](https://npm.im/@zazuko/trifid-plugin-iiif)                 | IIIF manifests                    |
| [`@zazuko/trifid-markdown-content`](./packages/markdown-content) | [![](https://badge.fury.io/js/@zazuko%2Ftrifid-markdown-content.svg)](https://npm.im/@zazuko/trifid-markdown-content)       | Create pages from Markdown files  |
| [`@zazuko/trifid-plugin-sparql-proxy`](./packages/sparql-proxy)  | [![](https://badge.fury.io/js/@zazuko%2Ftrifid-plugin-sparql-proxy.svg)](https://npm.im/@zazuko/trifid-plugin-sparql-proxy) | Trifid plugin for SPARQL proxy    |
| [`trifid-plugin-spex`](./packages/spex)                          | [![](https://badge.fury.io/js/trifid-plugin-spex.svg)](https://npm.im/trifid-plugin-spex)                                   | SPEX plugin for Trifid            |
| [`trifid-plugin-yasgui`](./packages/yasgui)                      | [![](https://badge.fury.io/js/trifid-plugin-yasgui.svg)](https://npm.im/trifid-plugin-yasgui)                               | YASGUI plugin for Trifid          |

### Testing the Docker image

The CI builds the Docker image, and runs smoke tests against it: [`packages/trifid/image-test/run.sh`](./packages/trifid/image-test/run.sh) starts an Oxigraph SPARQL endpoint with a small dataset, and the `docker-sparql` and `docker-fetch` instances of the image.
The tests check the health check, the pages and their assets, the SPARQL proxy, the dereferencing of an entity and the `404` answers, and fail if a container logs an error.

To run them locally, with Docker, curl and Node.js:

```sh
docker build -t trifid:smoke .
packages/trifid/image-test/run.sh trifid:smoke
```

They use the local ports `17878`, `18080` and `18081`.

## Support

Issues & feature requests should be reported on [GitHub](https://github.com/zazuko/trifid).

Pull requests are very welcome.

## License

Copyright Zazuko GmbH.

Trifid is licensed under the [Apache License, Version 2.0](./LICENSE).
