import { describe, it } from 'node:test';
import { deepStrictEqual, strictEqual } from 'node:assert';

import {
  assertRejection,
  startFakeSparqlEndpoint,
  startTestInstance,
} from '../lib/testing/index.ts';

import type { QueryOperation, TrifidPlugin } from '../types/index.ts';

/**
 * A plugin that answers every SPARQL query with `true`.
 */
const fakeEndpoint: TrifidPlugin = async () => ({
  routeHandler: async () => async (_request, reply) => {
    reply.type('application/sparql-results+json').send(JSON.stringify({ head: {}, boolean: true }));
  },
});

/**
 * A plugin that runs an ASK query against the default endpoint, and sends the result.
 *
 * @param trifid The plugin argument.
 * @returns The plugin.
 */
const askPlugin: TrifidPlugin = async ({ query }) => ({
  routeHandler: async () => async (_request, reply) => {
    // The result of an ASK query is typed as a boolean
    const result: boolean = await query('ASK { ?s ?p ?o }', { ask: true });
    reply.send(String(result));
  },
});

/**
 * Start an instance on a random port, with a relative default endpoint.
 *
 * @param subpath The subpath of the instance.
 * @returns The started instance.
 */
const start = (subpath?: string) =>
  startTestInstance(
    {
      endpoint: { module: fakeEndpoint, paths: ['/query'], methods: ['GET', 'POST'] },
      ask: { module: askPlugin, paths: ['/ask'], methods: ['GET'] },
    },
    { subpath, config: { globals: { endpoints: { default: { url: '/query' } } } } },
  );

describe('query', () => {
  it('should resolve a relative endpoint against the port the instance listens on', async () => {
    await using instance = await start();
    const response = await instance.fetch('/ask');

    strictEqual(response.status, 200);
    strictEqual(response.body, 'true');
  });

  it('should resolve a relative endpoint under the subpath', async () => {
    await using instance = await start('/SUBPATH');
    const response = await instance.fetch('/SUBPATH/ask');

    strictEqual(response.status, 200);
    strictEqual(response.body, 'true');
  });
});

/**
 * Start an instance whose `/run` route runs a query of the kind given in the
 * `kind` query parameter, with the `operation` query parameter as option.
 *
 * @param endpointUrl The URL of the default endpoint.
 * @param endpointOperation The operation configured for the endpoint.
 * @returns The started instance.
 */
const startWithOperation = (endpointUrl: string, endpointOperation?: string) => {
  const runPlugin: TrifidPlugin = async ({ query }) => ({
    routeHandler: async () => async (request, reply) => {
      const { kind, operation } = request.query as { kind: string; operation?: string };
      const options = { operation: operation as QueryOperation | undefined };
      try {
        if (kind === 'ask') {
          await query('ASK { ?s ?p ?o }', { ...options, ask: true });
        } else if (kind === 'select') {
          await query('SELECT * { ?s ?p ?o }', { ...options, select: true });
        } else {
          const { response } = await query('CONSTRUCT { ?s ?p ?o } { ?s ?p ?o }', options);
          for await (const _chunk of response) {
            // Read the whole response
          }
        }
        reply.send('done');
      } catch (error) {
        reply.code(500).send((error as Error).message);
      }
    },
  });
  return startTestInstance(
    { run: { module: runPlugin, paths: ['/run'], methods: ['GET'] } },
    {
      config: {
        globals: {
          endpoints: {
            default: {
              url: endpointUrl,
              ...(endpointOperation && { operation: endpointOperation }),
            },
          },
        },
      },
    },
  );
};

/**
 * Start an endpoint that answers every kind of query.
 *
 * @returns The endpoint.
 */
const startEndpoint = () =>
  startFakeSparqlEndpoint((request) => {
    if (request.query.startsWith('ASK')) {
      return {
        contentType: 'application/sparql-results+json',
        body: JSON.stringify({ head: {}, boolean: true }),
      };
    }
    if (request.query.startsWith('SELECT')) {
      return {
        contentType: 'application/sparql-results+json',
        body: JSON.stringify({ head: { vars: [] }, results: { bindings: [] } }),
      };
    }
    return { contentType: 'application/n-triples', body: '' };
  });

describe('query operation', () => {
  for (const kind of ['ask', 'select', 'construct']) {
    it(`should send ${kind} queries with GET by default`, async () => {
      await using endpoint = await startEndpoint();
      await using instance = await startWithOperation(endpoint.url);

      const response = await instance.fetch(`/run?kind=${kind}`);

      strictEqual(response.body, 'done');
      strictEqual(endpoint.requests[0]?.method, 'GET');
      strictEqual(endpoint.requests[0]?.body, '');
    });

    it(`should send ${kind} queries with the operation of the query`, async () => {
      await using endpoint = await startEndpoint();
      await using instance = await startWithOperation(endpoint.url);

      strictEqual(
        (await instance.fetch(`/run?kind=${kind}&operation=postUrlencoded`)).body,
        'done',
      );
      strictEqual((await instance.fetch(`/run?kind=${kind}&operation=postDirect`)).body, 'done');

      const [urlencoded, direct] = endpoint.requests;
      strictEqual(urlencoded?.method, 'POST');
      strictEqual(
        urlencoded?.headers['content-type']?.split(';')[0],
        'application/x-www-form-urlencoded',
      );
      strictEqual(
        new URLSearchParams(urlencoded?.body).get('query')?.startsWith(kind.toUpperCase()),
        true,
      );
      strictEqual(direct?.method, 'POST');
      strictEqual(direct?.headers['content-type']?.split(';')[0], 'application/sparql-query');
      strictEqual(direct?.body.startsWith(kind.toUpperCase()), true);
    });
  }

  it('should use the operation of the endpoint, unless the query sets one', async () => {
    await using endpoint = await startEndpoint();
    await using instance = await startWithOperation(endpoint.url, 'postUrlencoded');

    await instance.fetch('/run?kind=construct');
    await instance.fetch('/run?kind=construct&operation=get');

    deepStrictEqual(
      endpoint.requests.map((request) => request.method),
      ['POST', 'GET'],
    );
  });

  it('should keep the headers of the query with POST', async () => {
    await using endpoint = await startEndpoint();
    const headerPlugin: TrifidPlugin = async ({ query }) => ({
      routeHandler: async () => async (_request, reply) => {
        await query('ASK { ?s ?p ?o }', {
          ask: true,
          operation: 'postUrlencoded',
          headers: { 'x-test': 'kept' },
        });
        reply.send('done');
      },
    });
    await using instance = await startTestInstance(
      { run: { module: headerPlugin, paths: ['/run'], methods: ['GET'] } },
      { config: { globals: { endpoints: { default: { url: endpoint.url } } } } },
    );

    strictEqual((await instance.fetch('/run')).body, 'done');
    strictEqual(endpoint.requests[0]?.headers['x-test'], 'kept');
  });

  it('should reject an unknown operation', async () => {
    await using endpoint = await startEndpoint();
    await using instance = await startWithOperation(endpoint.url);

    const response = await instance.fetch('/run?kind=ask&operation=constructor');

    strictEqual(response.status, 500);
    strictEqual(
      response.body,
      'The `operation` query option must be one of `get`, `postUrlencoded`, `postDirect`',
    );
    strictEqual(endpoint.requests.length, 0);
  });

  it('should not start with an unknown operation for an endpoint', async () => {
    await assertRejection(
      startWithOperation('http://localhost:1/query', 'post'),
      /The `operation` of the SPARQL endpoint 'default' must be one of/,
    );
  });
});
