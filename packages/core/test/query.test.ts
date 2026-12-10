import { describe, it } from 'node:test';
import { strictEqual } from 'node:assert';

import { startTestInstance } from '../lib/testing/index.ts';

import type { TrifidPlugin } from '../types/index.ts';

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
