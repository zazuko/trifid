# Trifid Core

<img src="https://cdn.rawgit.com/zazuko/trifid/main/logo.svg" width="140px" height="140px" align="right" alt="Trifid Logo"/>

Just the core parts of Trifid (plugin loader, config handler, ...).
This package doesn't contain any handlers (SPARQL, file system, ...).

If you want an out of the box solution check [`trifid`](https://www.npmjs.com/package/trifid/).

## Documentation

The configuration of Trifid Core (server, globals, plugins, template, built-in plugins) is documented in the [configuration section of the Trifid README](https://github.com/zazuko/trifid#configuration).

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

- `startTestInstance(plugins, options)` starts an instance on a random port of `127.0.0.1`, with the given plugins and options (`subpath`, `logLevel`, `port`, `host`, and any other `config`).
  Its `fetch(path, init)` always reads the response body: an unread body keeps the connection open, and closing the instance then waits for the keep-alive timeout.
  The response has the `status`, the `headers`, the `contentType` (without its parameters), the `setCookies` (one per cookie), the `body` and a `json()` method.
  To send a custom `Host` header, which `fetch` does not allow, give the `host` option: `instance.fetch('/', { host: 'example.com' })`.
- `startFakeSparqlEndpoint(handler)` starts a local SPARQL endpoint that records the queries it receives (`requests`), and answers with the handler's `{ status, contentType, body }`.
  A `body` given as an array is sent in several chunks.
  When the handler throws, the endpoint answers with a `500`, and records the error in `errors`.
- `createPluginArgument(overrides)` creates a complete plugin argument, to call a plugin function directly; `createFakeLogger()` creates a logger that records its messages by level.
- `fetchText(url, init)` fetches a URL and reads its body; `assertRejection(promise, message)` checks that a promise rejects, optionally with the given message.
