# Trifid Core

<img src="https://cdn.jsdelivr.net/gh/zazuko/trifid@main/logo.svg" width="140px" height="140px" align="right" alt="Trifid Logo"/>

Just the core parts of Trifid (plugin loader, config handler, ...).
This package doesn't contain any handlers (SPARQL, file system, ...).

If you want an out of the box solution check [`trifid`](https://www.npmjs.com/package/trifid/).

## Documentation

The configuration of Trifid Core (server, globals, plugins, template, built-in plugins) is documented in the [configuration section of the Trifid README](https://github.com/zazuko/trifid#configuration).
To write your own plugins, see [Writing a plugin](https://github.com/zazuko/trifid#writing-a-plugin).

## Command line

The package provides the `trifid-core` command, which starts an instance with a configuration file:

```sh
npx trifid-core --config config.yaml --port 3000
```

- `-c` or `--config`: the configuration file, `config.yaml` (in the current directory) by default.
  A relative path is resolved from the current directory.
- `-p` or `--port`: the port to listen on, instead of the one of the configuration.

## API

The default export creates an instance:

```js
import trifid from 'trifid-core';

const instance = await trifid({
  extends: ['config.yaml'],
  server: {
    listener: { port: 3000 },
  },
});
await instance.start();
```

`trifid(config, additionalPlugins)` resolves to an object with:

- `start()`: starts the server, and resolves to it once it listens;
- `server`: the [Fastify](https://fastify.dev/) server;
- `config`: the configuration, once the files it extends are merged and its values resolved.

The configuration is an object, with the same properties as a [configuration file](https://github.com/zazuko/trifid#configuration).
As it has no directory, its relative paths (`extends`, `file:` values) are resolved from the current directory.
`additionalPlugins` gives plugins by name, as in `plugins`, but with the plugin function itself as `module`; the plugins of the configuration win over them.

The package also exports helpers for plugins:

- `getRequestUrl(request)`: the full URL the client requested, using the `X-Forwarded-Proto` and `X-Forwarded-Host` headers behind a proxy;
- `getRequestSignal(request)`: a signal that aborts when the client goes away before the response is complete, to give to `query` (see [Globals](https://github.com/zazuko/trifid#globals));
- `normalizeSubpath(value)` and `joinSubpath(subpath, path)`: normalize a subpath, so that it starts and ends with `/`, and prefix a path with it (see [Serving under a subpath](https://github.com/zazuko/trifid#serving-under-a-subpath));
- `serializeForScript(value)`: serialize a value for an inline script of a template;
- `sparqlSupportedTypes`: the media types that `sparqlSerializeQuadStream` supports (JSON-LD, N-Triples, RDF/XML, Turtle, TriG and CSV);
- `sparqlSerializeQuadStream(quadStream, mediaType)`: serialize a stream of quads to a string, in one of these media types;
- `sparqlSerializeFormattedStream(stream)`: read a stream of text, such as the output of an RDF serializer, into a string;
- `sparqlGetRewriteConfiguration(rewrite, datasetBaseUrl, subpath)`: compute the IRI rewriting of a plugin, from its `rewrite` and `datasetBaseUrl` options.

The types of the configuration and of the plugins, such as `TrifidPlugin`, are exported too.

## Testing plugins

`trifid-core/test` exports helpers to test Trifid plugins with the Node.js test runner (or any other one):

```ts
import { describe, it } from 'node:test';
import { strictEqual } from 'node:assert';

import {
  assertRejection,
  createPluginArgument,
  startFakeSparqlEndpoint,
  startTestInstance,
} from 'trifid-core/test';

import myPlugin from '../index.ts';

describe('my plugin', () => {
  it('should answer', async () => {
    // Closed automatically at the end of the block
    await using endpoint = await startFakeSparqlEndpoint(() => ({
      contentType: 'application/sparql-results+json',
      body: '{"head":{},"boolean":true}',
    }));
    await using instance = await startTestInstance(
      { myPlugin: { module: myPlugin, paths: ['/my-plugin'], config: {} } },
      { config: { globals: { endpoints: { default: { url: endpoint.url } } } } },
    );

    const response = await instance.fetch('/my-plugin');
    strictEqual(response.status, 200);
    strictEqual(endpoint.requests.length, 1);
  });

  it('should require a configuration field', async () => {
    await assertRejection(myPlugin(createPluginArgument({ config: {} })), /missing/);
  });
});
```

- `startTestInstance(plugins, options)` starts an instance with the given plugins, whose `module` is the plugin function itself.
  The options are `port` (`0` by default, a random free port), `host` (`127.0.0.1` by default), `subpath`, `logLevel` (`warn` by default), and `config`, any other configuration (`globals`, `template`, `plugins`, …).
  The instance has the Fastify `server`, the `url` it listens on (the origin, without the subpath), and a `close()` method; `await using` closes it at the end of the block.
  Its `fetch(path, init)` always reads the response body: an unread body keeps the connection open, and closing the instance then waits for the keep-alive timeout.
  The path includes the subpath, if any.
  The response has the `status`, the `headers`, the `contentType` (without its parameters), the `setCookies` (one per cookie), the `body`, a `json()` method, and the final `url` and whether a redirect was followed (`redirected`).
  To send a custom `Host` header, which `fetch` does not allow, give the `host` option: `instance.fetch('/', { host: 'example.com' })`; redirects are then not followed.
- `startFakeSparqlEndpoint(handler)` starts a local SPARQL endpoint, whose `url` can be used in `globals.endpoints`.
  It records the requests it receives (`requests`, with their `method`, `headers`, `query` and `body`), and answers with the handler's `{ status, contentType, body }`.
  A `body` given as an array is sent in several chunks.
  When the handler throws, the endpoint answers with a `500`, and records the error in `errors`.
  `respond(handler)` changes the handler, `reset()` forgets the recorded requests and errors, and `close()` stops the endpoint; `await using` stops it too.
- `createPluginArgument(overrides)` creates a complete plugin argument, to call a plugin function directly; `createFakeLogger()` creates a logger that records its messages by level.
- `fetchText(url, init)` fetches a URL and reads its body; `assertRejection(promise, message)` checks that a promise rejects, optionally with the given message.
- `getListenerURL(server)` gives the URL a started Fastify server listens on.
