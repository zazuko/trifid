import { describe, it } from 'node:test';
import { strictEqual } from 'node:assert';

import trifidCore, { getListenerURL } from '../index.ts';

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
    reply.send(String(await query('ASK { ?s ?p ?o }', { ask: true })));
  },
});

/**
 * Start an instance on a random port, with a relative default endpoint.
 *
 * @param subpath The subpath of the instance.
 * @returns The URL of the instance, and a function to close it.
 */
const start = async (subpath?: string) => {
  const instance = await trifidCore(
    {
      server: { listener: { port: 0 }, logLevel: 'warn', ...(subpath ? { subpath } : {}) },
      globals: { endpoints: { default: { url: '/query' } } },
    },
    {
      endpoint: { module: fakeEndpoint, paths: ['/query'], methods: ['GET', 'POST'] },
      ask: { module: askPlugin, paths: ['/ask'], methods: ['GET'] },
    },
  );
  const listener = await instance.start();
  return { url: getListenerURL(listener), close: () => listener.close() };
};

describe('query', () => {
  it('should resolve a relative endpoint against the port the instance listens on', async () => {
    const { url, close } = await start();
    try {
      const response = await fetch(`${url}/ask`);
      const body = await response.text();

      strictEqual(response.status, 200);
      strictEqual(body, 'true');
    } finally {
      await close();
    }
  });

  it('should resolve a relative endpoint under the subpath', async () => {
    const { url, close } = await start('/SUBPATH');
    try {
      const response = await fetch(`${url}/SUBPATH/ask`);
      const body = await response.text();

      strictEqual(response.status, 200);
      strictEqual(body, 'true');
    } finally {
      await close();
    }
  });
});
