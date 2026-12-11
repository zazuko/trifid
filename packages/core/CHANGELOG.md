# trifid-core

## 6.4.0

### Minor Changes

- 54a7f7b: When a configuration extends other files, and when the `globals` are merged into the configuration of a plugin, a list now replaces the earlier list as a whole: it was merged item by item, so that a list of `en` and `de` over a list of `en`, `fr`, `de` and `it` gave `en`, `de`, `de` and `it`.
  Objects are still merged deeply.
- 5301abb: Give plugins `getInstanceUrl`, and export the `isSafeIri` helper, to query an endpoint safely.
  
  - `getInstanceUrl()`, given to plugins, gives the URL of the instance with its subpath (such as `http://0.0.0.0:8080/`), from the listener configuration and the port the instance listens on. Resolve relative endpoint URLs against it, as `query` does, rather than against the URL of the request, whose host comes from the `Host` or `X-Forwarded-Host` header.
  - `isSafeIri(value)` tells whether a value is an absolute IRI without any of the characters that could end it and change a SPARQL query (`<`, `>`, `"`, `{`, `}`, `|`, `^`, `` ` ``, `\`, a space or a control character). Check the IRIs that come from a request with it, before putting them in a query.
  
  `createPluginArgument` of `trifid-core/test` gives a `getInstanceUrl` that returns `http://localhost/`, under the subpath.
- a589ffd: The CORS headers no longer allow credentials by default.
  Trifid answered any origin with that origin in `Access-Control-Allow-Origin` and with `Access-Control-Allow-Credentials: true`, so that the pages of any site could send requests with the cookies of the user and read the responses.
  It now answers with `Access-Control-Allow-Origin: *`, without `Access-Control-Allow-Credentials`: the pages of any site can still read the public responses, but the browsers no longer send cookies with these requests.
  
  Configure CORS with the new `server.cors` option:
  
  - `server.cors: false` disables CORS: no CORS header is sent.
  - `server.cors.origins` lists the origins (such as `https://example.com`) that can read the responses; a string can list several origins separated by commas.
  - `server.cors.credentials: true` sends `Access-Control-Allow-Credentials: true` to these origins, so that the browsers send their cookies. It needs a list of origins, without `*`: Trifid does not start otherwise.
  
  A deployment whose pages on another origin need to send cookies to Trifid must now list these origins:
  
  ```yaml
  server:
    cors:
      origins:
        - https://app.example.com
      credentials: true
  ```
- 54a7f7b: Configure the languages of the instance with `globals.languages`: `supported`, the languages that the `lang` query parameter can select (`en`, `fr`, `de` and `it` by default), and `default`, the language of the requests that ask for none of them (the first supported language by default).
  
  Without a `lang` query parameter or an `i18n` cookie, the language is now the best supported language of the `Accept-Language` header of the browser, before the default language.
  The HTML responses have a `Vary: Accept-Language` header, so that a cache keeps a page for each language.
  A cookie with an unsupported language is ignored, and the languages are matched whatever their case.
  
  The session gives `supportedLanguages`, and `languageSource`, which says where the language comes from: `query`, `cookie`, `header` or `default`.
- e85c76a: Choose how SPARQL queries are sent to an endpoint, with the `operation` option: `get` (by default), `postUrlencoded` or `postDirect`, as in the SPARQL protocol.
  
  It can be set for each endpoint, in `globals.endpoints`, or for one query, with the `operation` option of the `query` function given to plugins.
  `POST` requests keep long queries out of the URL, which servers and proxies limit in length.
- d7d6f43: The `query` function given to plugins accepts a `signal` option, to abort a query.
  
  The new `getRequestSignal(request)` helper gives a signal that aborts when the client goes away before the response is complete.
  Give it to `query`, so that the endpoint stops running a query whose result nobody will read.
  An aborted query rejects with an `AbortError`, or its response stream fails with it.
  
  Prefer it to Fastify's `request.signal`, which aborts as soon as the body of a `POST` request has been read, while the client is still waiting for the response.
  
  An error of the endpoint response, such as an aborted query, now also reaches the stream returned for a `CONSTRUCT` or `DESCRIBE` query when `rewriteResponse` is used: the stream used to stay open instead.
  
  The requests recorded by the fake SPARQL endpoint of `trifid-core/test` have a `signal`, which aborts when the client goes away before the response is complete.
- 9ac9534: Add the `serializeForScript` helper, to put values in an inline script of a template.
  
  It serializes a value as JSON, and escapes the characters that could end the script or a single-quoted string (`<`, `>`, `&`, `'`, and the U+2028 and U+2029 line separators).
  Use the result as a JavaScript value (`const options = {{{ options }}};`).
  In the older `JSON.parse('{{{ options }}}')` form, it cannot inject a script either, but values with a `"`, a `\` or a line break are not read correctly: use the direct form.
- d7f14de: Add the `parseJson` template helper, which parses a JSON string so that a template can read its values, such as the `jsonld` variable of the entity renderer: `{{#with (parseJson jsonld)}}{{this.[http://purl.org/dc/terms/title]}}{{/with}}`.
  A missing or empty value gives nothing, and invalid JSON is an error.

### Patch Changes

- 74187e4: `getRequestUrl` now checks the protocol and the host it reads from the request.
  They come from the `X-Forwarded-Proto`, `X-Forwarded-Host` and `Host` headers, which any client can set: a forged header gave URLs such as `javascript:…` or `http://x//evil.com/…`, which could end up in links and redirects.
  
  - The protocol must be `http` or `https`, whatever its case; otherwise the protocol of the connection is used.
  - The host must be a DNS name, an IPv4 address or an IPv6 address in brackets, with an optional port; otherwise the `Host` header is used if it is valid, or else the address and the port the request came in on.
  
  Requests from a well-behaved reverse proxy get the same URLs as before.
- e543a2c: The `-p` (`--port`) option of the `trifid` and `trifid-core` commands accepts `0`, to listen on a free port, instead of ignoring it, and refuses a value that is not a port number, instead of ignoring it.
- 5304ca1: Resolve the values of an extended configuration file only once: a value such as `env:NAME` whose result starts with a prefix (`env:`, `file:` or `cwd:`) is no longer resolved a second time.
- 23ef911: Resolve the relative paths of a configuration given as an object (its `extends` and its `file:` values) from the current working directory, instead of its parent directory.
- 407278c: A CONSTRUCT or DESCRIBE query rejects when the endpoint answers with an error status, with the status and the start of the message of the endpoint.
  Its error message was read as RDF, and the plugins failed with unrelated errors, such as the entity renderer logging "Cannot read properties of null".
- ff646c8: The CSV output gives the value of typed and language-tagged literals, instead of `[object Object]`.
- d30430f: The CSV output keeps the values of a description with several subjects, instead of only listing the subjects: it then has a `subject` column before the `key` and `value` columns.
  The CSV output of a description with a single subject is unchanged.
- e89b5da: A plugin can be disabled by setting it to `null` in the `plugins` block: it removes the plugin of the same name of an extended configuration file, or a built-in plugin such as `health`.
  The configuration schema used to reject `null`.
- 12f1161: Fix the paths of the static files when Trifid is installed in a directory whose path has spaces or non-ASCII characters, or on Windows: `file://` URLs are now converted with `fileURLToPath`, instead of removing their `file://` prefix, which kept the percent-encoded characters (`My%20Projects`) and gave `/C:/…` paths on Windows.
  
  Absolute paths are also recognized on Windows (`C:\plugins\plugin.js`), in the `module` of a plugin and in the `cwd:` and `file:` configuration prefixes. An absolute path given to these prefixes is now kept as it is when it ends with a `/` or contains `..`, instead of being appended to the base directory.
- 110ae09: Stop the server gracefully on `SIGTERM` and `SIGINT`.
  
  Importing `trifid-core` no longer installs signal handlers that exit the process at once, cutting the requests in progress and skipping the `close` handlers of the plugins: an application that uses it as a library now handles the signals itself.
  
  The `trifid` and `trifid-core` commands now close the server on `SIGTERM` and `SIGINT`: they wait for the requests in progress (at most 10 seconds), run the `close` handlers, send the pending telemetry, and exit.
  `trifid-core` exports the `closeOnSignals` and `shutdownTelemetry` functions, to do the same in an application.
- 929c28b: Put IPv6 addresses in brackets in the URL given by `getListenerURL` and in the startup log (`http://[::1]:8080`).
  `startTestInstance` listens on `127.0.0.1` by default, instead of all the interfaces, and accepts a `host` option.
- 418ad39: Log the errors of the requests with the logger of the instance.
  They were logged with the logger of Fastify, which Trifid disables, so that the server errors were never logged.
  A server error (answered with a `500`) is now logged at the `error` level, with the method, the URL and the error; a client error, such as a body that is too large, at the `debug` level.
- 0c3fe2a: Do not decompress the request bodies.
  A body sent with `Content-Encoding: gzip`, `deflate` or `br` was decompressed before being read, so that a body of a few kilobytes could inflate to the 25 MiB of the body limit.
  Such a body is now read as it is: a compressed JSON body is answered with a 400, for example.
  Send the request bodies uncompressed.
  
  The responses are still compressed, as the client accepts.
- 7a51bc6: Resolve the promise of the `notFound` function given to the plugins at once when the client is already gone, or the response already sent, instead of never.
- 6794e8c: Fix the merge of the layout options of a page with the `template` configuration:
  
  - the `styles` and `scripts` of a page are added after the configured ones, instead of replacing them item by item (`['a.js', 'b.js']` and `['c.js']` gave `['c.js', 'b.js']`); other lists replace the configured ones;
  - rendering a page no longer changes the values of `server.locals` and of the session shared between requests, such as the list of supported languages, when the context sets `locals` or `session`.
- 329db6b: Fix the rewriting of IRIs with a `datasetBaseUrl` that contains a `$`, which was read as a replacement pattern (`$&` inserted the matched origin), or a fragment, which is now dropped as the query string is.
- 614ebf1: Fix the rewriting of query results, when `datasetBaseUrl` is rewritten:
  
  - the values of SELECT results are rewritten everywhere, not only at their first occurrence;
  - the rewritten response of a CONSTRUCT or DESCRIBE query can be read with `for await`, as its type says;
  - IRIs with a fragment, such as `https://example.com/resource#this`, are rewritten too.
- a395eff: `sparqlSerializeQuadStream` rejects when the quad stream it serializes fails, for example with malformed data or a response that is aborted.
  The Turtle, RDF/XML and TriG serializers did not listen for the errors of their input: the error was left unhandled, and the process exited.
- de2904d: Apply the `bodyLimit` server option to `application/sparql-query` request bodies, as to the other bodies.
  The whole body was read in memory, whatever its size; a larger body is now answered with a 413.
  The limit of all request bodies is now 25 MiB by default, instead of Fastify's 1 MiB, so that large SPARQL queries can be sent; it can be changed with `server.options.bodyLimit`.
  
  The body is also decoded as a whole, so that a character split between two chunks of the request is not broken.
  
  Client errors keep their status, with the standard message for it, instead of being answered with a 500: for example a 413 for a body that is too large, or a 400 for a body that cannot be parsed.
  Other errors are still answered with a generic 500.
- 44be8cd: Redirect the subpath without its trailing slash to the subpath: with `server.subpath: /SUBPATH`, a `GET` request to `/SUBPATH` is redirected to `/SUBPATH/` (with a `302`, keeping the query string), instead of answering with a `404`.

## 6.3.0

### Minor Changes

- 0a4f088: Test helpers (`trifid-core/test`): the responses now have the `setCookies` (one per cookie), and `fetchText` and `instance.fetch` accept a `host` option, to send a custom `Host` header, which `fetch` does not allow.
- 4b71d9c: Add test helpers for plugins, exported as `trifid-core/test`: `startTestInstance`, `startFakeSparqlEndpoint`, `createPluginArgument`, `createFakeLogger`, `fetchText` and `assertRejection`.
  They are documented in the README of `trifid-core`.
  
  `assertRejection` now also accepts the expected error message, as a string or a regular expression.
- 27c4fd1: Improve the types for plugins:
  
  - `query` now has a result type that depends on its options: `boolean` with `ask: true`, the result rows (`QueryResultRow[]`) with `select: true`, and the response stream with its content type (`QueryResult`) otherwise. Code that assigned its own function to a `TrifidQuery` may need a cast.
  - `request.cookies`, `reply.setCookie()` and `request.accepts()` are now typed in every package that imports `trifid-core`, without casts.
  - New `getRequestUrl(request)` helper, that returns the full URL of a request (protocol, host, port, path and query string).
  - `QueryOptions`, `QueryResult`, `QueryResultRow`, `RewriteResponseOptions` and `AnyQueryResult` are now exported. `TrifidQueryOptions` extends `QueryOptions`, instead of repeating it.
  - `RequestWithSession` and `TrifidServer` are deprecated: use `FastifyRequest` and `FastifyInstance`, which now have the `session` and the `locals`.
  - `createPluginArgument` (from `trifid-core/test`) accepts any `query` function that resolves to a query result.

### Patch Changes

- e382b5e: Fix the lifetime of the `i18n` and `endpointName` cookies: they now expire after a month, as intended.
  Their `maxAge` was given in milliseconds instead of seconds, so they were kept for about 82 years (or the maximum the browser allows).
- 6680155: The `trifid-core` command now accepts an absolute path for its `--config` option.
  Before, the path was always joined to the current working directory.
- 5343260: When a configuration extends several files, a later file now overrides an earlier one for `globals`, `server` and `template`, as it already did for `plugins`.
  Before, an earlier file won for `globals`, `server` and `template`.
- 58de28f: Load the fonts of the default stylesheet from the subpath of the instance, when `server.subpath` is configured.
- 8102d9c: Internal cleanup of the core, with two fixes:
  
  - Each instance now has its own Handlebars environment: the template helpers and partials of an instance no longer leak into the other instances of the same process. Helpers must be registered with `registerTemplateHelper` (given to the plugins), as the built-in plugins do: helpers registered directly on the global `Handlebars` object are not available in the templates anymore.
  - The default routing of a plugin (`defaultConfiguration`) can now give its `paths`, `methods` and `hosts` as a single string, as in the configuration.
- c2c7783: Resolve relative SPARQL endpoint URLs (like `/query`) against the port the instance actually listens on. With `server.listener.port: 0` (a random port), they were resolved against port `0`, so the queries failed.
  An endpoint without a `url` now makes the startup fail with a clear error.
- 65e7d42: Template engine fixes:
  
  - The partials configured in `template.partials` are now loaded before the instance starts: a missing partial file now makes the startup fail with a clear error, instead of an unhandled rejection.
  - The `ifEquals` helper now renders its block with the current context: before, the variables used inside the block were empty.
- fb333c7: Stop publishing the `config.yaml` and `config2.json` development examples: they load plugins from `.ts` files and directories that are not part of the package, so they could not be used from it.
- bebed58: Upgrade dependencies:
  
  - `trifid-core`: `@fastify/otel` to 1.0.3
  - `@zazuko/trifid-plugin-ckan`: `xmlbuilder2` to 5.0.0

## 6.2.0

### Minor Changes

- 7407730: Upgrade `@fastify/static` to v11, and stop serving dotfiles from the `static` plugin by default.
  
  Files and directories whose name starts with a dot (`.env`, `.git`, `.well-known`, …) in the configured `directory` now return a 404, so that sensitive files left in it are not exposed.
  
  The new `dotfiles` option (`ignore` by default, `allow` or `deny`) restores the previous behavior, for example to serve `/.well-known/security.txt`:
  
  ```yaml
  plugins:
    static:
      module: trifid-core/plugins/static.js
      paths: /
      config:
        directory: file:public
        dotfiles: allow
  ```

### Patch Changes

- 5842852: Upgrade the OpenTelemetry SDK packages (`@opentelemetry/sdk-node` and the OTLP exporters to 0.302.0, `@opentelemetry/resources` and `@opentelemetry/sdk-metrics` to 3.1.2, `@opentelemetry/auto-instrumentations-node` to 0.84.1) and `@fastify/otel` to 1.0.2.
  
  The exported traces and metrics are unchanged.
- 88ad169: Upgrade dependencies:
  
  - `trifid-core`: `@fastify/compress` to 9.3.1, `@fontsource/playfair-display` and `@fontsource/roboto` to 5.3.1
  - `@zazuko/trifid-plugin-ckan`: `xmlbuilder2` to 4.1.0
  - `@zazuko/trifid-plugin-iiif`: `through2` to 5.0.13

## 6.1.0

### Minor Changes

- ae47ffc: Add support for serving an instance under a subpath.
  
  Instances are served at the root of a domain by default. Deployments that only
  have a subdomain, and already serve other things on it, can now mount Trifid
  under a subpath instead:
  
  ```yaml
  server:
    subpath: /SUBPATH
  ```
  
  A resource whose IRI is `http://example.org/path/resource` is then served as
  `https://example.com/SUBPATH/path/resource`. The subpath is applied to the
  routes of every plugin, to the static files, to the templates, and to the IRI
  rewriting, so links and content negotiation keep pointing at the right place.
  
  Endpoint URLs configured as root-relative paths (such as `url: /query`) refer to
  a route of the instance itself, so they now resolve under the subpath too and do
  not need to be adjusted.
  
  Templates receive the subpath as the `subpath` variable, which always ends with a
  slash so that it can be interpolated directly:
  
  ```handlebars
  <link rel="stylesheet" href="{{subpath}}static/core/style.css" />
  ```
  
  Plugins receive it as `subpath` on their argument, and `normalizeSubpath` /
  `joinSubpath` are exported to help them mount their own static files.
  
  The default value is `/`, which is exactly the previous behaviour, so existing
  configurations and plugins are unaffected.

### Patch Changes

- e83a5ba: Report an unusable template file in the `view` plugin instead of failing on the
  first request.
  
  The template is only read when a request comes in, so a `path` pointing at a
  file that does not exist, cannot be read, or is not a file at all stayed
  unnoticed until the route was hit and answered with a 500. Those cases are now
  reported as an error when the instance starts:
  
  ```
  ERROR (welcome): the template file '/srv/trifid/welcome.hbs' does not exist
  ERROR (welcome): the template file '/srv/trifid/welcome.hbs' cannot be read (permission denied)
  ERROR (welcome): the template path '/srv/trifid/views' is not a file
  ```
  
  A missing `path` field is now logged as well, in addition to the error that was
  already thrown.

## 6.0.3

### Patch Changes

- 4c40e5d: Update `fastify` to `^5.12.1`.

## 6.0.2

### Patch Changes

- 967c329: Update dependencies: `fastify` to `^5.12.0`, `yaml` to `^2.9.0`, and
  `@fontsource/playfair-display` / `@fontsource/roboto` to `^5.3.0`.

## 6.0.1

### Patch Changes

- b0af3b4: Fix module resolution in trifid-core.

## 6.0.0

### Major Changes

- 3c9ceba: Convert the whole codebase into TypeScript.

  This is is marked as a major change, as some imports may need to be updated.

- 51ea8bc: New design ; this updates some styles and elements. For people that were doing some customizations, it may be a breaking change.

## 5.3.2

### Patch Changes

- cc82fa2: Do not show warnings for empty (but defined) environment variables.

## 5.3.1

### Patch Changes

- b3137cd: Include `otel.js` which was missing if using the npm module directly.

## 5.3.0

### Minor Changes

- c1b8591: Export OpenTelemetry metrics

### Patch Changes

- e124f78: Use default environment variables to configure OpenTelemetry

## 5.2.0

### Minor Changes

- 7d21f77: Add OpenTelemetry support.

  Just start Trifid with the `OTEL_EXPORTER_OTLP_ENDPOINT` environment variable set to your OpenTelemetry endpoint, like `https://example.com/v1/traces`.

## 5.1.2

### Patch Changes

- 98fee3a: Upgrade `@fastify/compress` to 8.1.0 so that it supports zstd

## 5.1.1

### Patch Changes

- 51abb95: Bump `@fastify/cors` from 10.0.2 to 11.0.0.
  This only adds CORS headers on `GET`, `POST` and `HEAD` methods.

## 5.1.0

### Minor Changes

- 007e201: Upgrade Fastify to v5.

### Patch Changes

- 080f5d8: Harmonize author and keywords fields
- a97a6a0: Use Apache 2.0 license

## 5.0.2

### Patch Changes

- b26b6e9: Add support for turtle compression

## 5.0.1

### Patch Changes

- 76c0832: Add compression support for additional content-types: n-triples, n-quads, trig and JSON SPARQL results.

## 5.0.0

### Major Changes

- 1cafa55: Support for compression by default.

  This change is considered as a breaking change as the `routeHandler` now needs to return the `reply` object in order to be compatible with the support for compression. This is necessary to allow the server to handle the compression of the response.

  Before migrating, make sure to update your custom plugins and upgrade all plugins to the latest version.

### Patch Changes

- 1cafa55: Return `reply` in the `routeHandler`, in order to be compatible with the support for compression.

## 4.1.0

### Minor Changes

- 27d3bc1: Introduce a `server.logFormat` configuration option, to either output JSON or pretty-formated logs.

## 4.0.7

### Patch Changes

- b03bdb5: Fix support of root path for the static plugin.
- eff233a: Export `getListenerURL` function that can be used for any test case for example.

## 4.0.6

### Patch Changes

- 2346a1c: Bump `pino` from 8.20.0 to 9.1.0

## 4.0.5

### Patch Changes

- 009d545: Upgrade `sparql-http-client` to v3.0.0

## 4.0.4

### Patch Changes

- 46e7670: Add support for `application/sparql-query` content type

## 4.0.3

### Patch Changes

- 2a6b31f: Add a `server.options` field to configure the Fastify instance with extra fields.

  Here is a list of all supported options: https://fastify.dev/docs/latest/Reference/Server/#factory

- 2a6b31f: Remove old `server.express` configuration field, which was deprecated.

## 4.0.2

### Patch Changes

- 3f2271d: Allow to send custom headers to a SPARQL endpoint using the `query` function

## 4.0.1

### Patch Changes

- 6667f40: The locals plugins should use the cookies path set as `/`.

## 4.0.0

### Major Changes

- e8faa76: The `render` function requires the request as first argument.

## 3.0.0

### Major Changes

- 849fa3d: Health check is now exposed at `/healthz` instead of `/health`
- 4b515f8: Use 'plugins' instead of 'middlewares'
- 849fa3d: Trifid Plugins should return an object:

  ```js
  /** @type {import('trifid-core/types/index.js').TrifidPlugin} */
  const factory = async (trifid) => {
    return {
      defaultConfiguration: async () => {
        return {
          methods: ["GET"],
          paths: ["/hello"],
          // ...
        };
      },
      routeHandler: async () => {
        /**
         * Route handler.
         * @param {import('fastify').FastifyRequest} _request Request.
         * @param {import('fastify').FastifyReply} reply Reply.
         */
        const handler = async (_request, reply) => {
          reply.send("Hello, world!");
        };
        return handler;
      },
    };
  };

  export default factory;
  ```

  The factory should also be a promise.

  Previously, the factory was a function that returned an Express middleware.
  Since the move to Fastify, we are now returning an object with two methods: `defaultConfiguration` and `routeHandler`.
  The `routeHandler` method should return a route handler function.
  The `defaultConfiguration` method should return the default configuration for the plugin.
  This allows the user to use the plugin with the default configuration or to override it.
  This can be useful to simplify the Trifid configuration files.

- d9963cd: Remove the `rewrite` middleware

### Minor Changes

- a454dbb: Expose a `query` function that can be used in all plugins to perform a SPARQL query
- 1dd9ae7: Allow listening on a random port by using port `0`.

### Patch Changes

- 3ab5eb3: Add support for JSON-encoded and URL-encoded bodies by default
- 69d6ad0: Improve included TypeScript types.

## 2.7.1

### Patch Changes

- 371f4f8: Do not display a body in case of errors.
  This is not possible without breaking components that are using hijackresponse for now.

## 2.7.0

### Minor Changes

- a94543c: Improve types in general.

  `trifid.start` now returns a `Promise<import('http').Server>` instead of `void`.
  This allows to wait for the server to be ready before doing anything else.

- 552ecf9: The errors middleware is now returning the description of the status code in the body.

## 2.6.3

### Patch Changes

- cb227a3: Use toString method to convert IRI URL into a string
- 141786b: Upgrade dependencies

## 2.6.2

### Patch Changes

- 735bf99: Import trifid-core into trifid mono-repo.

## 2.6.1

### Patch Changes

- 42a309f: Upgrade yaml to 2.2.2
- 42a309f: Upgrade some dev dependencies
- 42a309f: Upgrade pino to 8.14.1
- 42a309f: Upgrade commander to 10.0.1

## 2.6.0

### Minor Changes

- 6b895c8: Publish lock file and upgrade some dependencies

## 2.5.6

### Patch Changes

- 19979b7: Have more open CORS policy
