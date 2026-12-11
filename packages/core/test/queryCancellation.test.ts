import { once } from 'node:events';
import { describe, it } from 'node:test';
import { rejects, strictEqual } from 'node:assert';

import { getRequestSignal } from '../index.ts';
import { generateClient } from '../lib/sparql/client.ts';
import { startFakeSparqlEndpoint, startTestInstance } from '../lib/testing/index.ts';

import type { FakeSparqlHandler, FakeSparqlRequest } from '../lib/testing/index.ts';
import type { QueryResult, TrifidPlugin } from '../types/index.ts';

/**
 * A handler that never answers: it waits until the client goes away.
 *
 * @param request The request.
 * @returns Never resolves before the client aborts.
 */
const neverAnswer: FakeSparqlHandler = async (request) => {
  if (!request.signal.aborted) {
    await once(request.signal, 'abort');
  }
  return {};
};

/**
 * Wait until the endpoint has received a request.
 *
 * @param requests The requests received by the endpoint.
 * @returns The first request.
 */
const firstRequest = async (requests: FakeSparqlRequest[]): Promise<FakeSparqlRequest> => {
  while (requests.length === 0) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  return requests[0] as FakeSparqlRequest;
};

/**
 * Wait until the endpoint sees that the client went away.
 *
 * @param request The request received by the endpoint.
 */
const clientWentAway = async (request: FakeSparqlRequest) => {
  if (!request.signal.aborted) {
    await once(request.signal, 'abort');
  }
};

describe('query cancellation', () => {
  for (const [kind, options] of [
    ['ASK', { ask: true }],
    ['SELECT', { select: true }],
    ['CONSTRUCT', {}],
  ] as const) {
    it(`should abort a ${kind} query while waiting for the endpoint`, async () => {
      await using endpoint = await startFakeSparqlEndpoint(neverAnswer);
      const client = generateClient(endpoint.url, {});
      const controller = new AbortController();

      const result = client.query('ASK {}', { ...options, signal: controller.signal });
      const request = await firstRequest(endpoint.requests);
      controller.abort();

      await rejects(result, { name: 'AbortError' });
      await clientWentAway(request);
    });
  }

  it('should not send a query whose signal is already aborted', async () => {
    await using endpoint = await startFakeSparqlEndpoint();
    const client = generateClient(endpoint.url, {});

    await rejects(client.query('ASK {}', { ask: true, signal: AbortSignal.abort() }), {
      name: 'AbortError',
    });
    strictEqual(endpoint.requests.length, 0);
  });

  it('should abort a CONSTRUCT query while its rewritten response is streamed', async () => {
    await using endpoint = await startFakeSparqlEndpoint(() => ({
      contentType: 'application/n-triples',
      body: Array.from(
        { length: 1000 },
        () => '<http://example.com/s> <http://example.com/p> "o" .\n',
      ),
    }));
    const client = generateClient(endpoint.url, {});
    const controller = new AbortController();

    const { response } = (await client.query('CONSTRUCT {} WHERE {}', {
      rewriteResponse: [{ find: 'http://example.com/', replace: 'http://example.org/' }],
      signal: controller.signal,
    })) as QueryResult;
    const [firstChunk] = (await once(response, 'data')) as [Buffer];
    // The first results are rewritten
    strictEqual(
      firstChunk.toString().split('\n')[0],
      '<http://example.org/s> <http://example.org/p> "o" .',
    );

    controller.abort();
    const [error] = (await once(response, 'error')) as [Error];
    strictEqual(error.name, 'AbortError');
    await clientWentAway(endpoint.requests[0] as FakeSparqlRequest);
  });

  it('should still run queries without a signal', async () => {
    await using endpoint = await startFakeSparqlEndpoint(() => ({
      contentType: 'application/sparql-results+json',
      body: JSON.stringify({ head: {}, boolean: true }),
    }));
    const client = generateClient(endpoint.url, {});

    strictEqual(await client.query('ASK {}', { ask: true }), true);
    strictEqual(
      await client.query('ASK {}', { ask: true, signal: new AbortController().signal }),
      true,
    );
  });

  it('should not abort the query of a plugin while the client waits for a POST response', async () => {
    await using endpoint = await startFakeSparqlEndpoint(async () => {
      // Answer after the request body has been read for some time
      await new Promise((resolve) => setTimeout(resolve, 50));
      return {
        contentType: 'application/sparql-results+json',
        body: JSON.stringify({ head: {}, boolean: true }),
      };
    });
    const plugin: TrifidPlugin = async ({ query }) => ({
      routeHandler: async () => async (request, reply) => {
        const result = await query('ASK {}', { ask: true, signal: getRequestSignal(request) });
        reply.send(String(result));
      },
    });
    await using instance = await startTestInstance(
      { ask: { module: plugin, paths: ['/ask'], methods: ['POST'] } },
      { config: { globals: { endpoints: { default: { url: endpoint.url } } } } },
    );

    const response = await instance.fetch('/ask', {
      method: 'POST',
      body: new URLSearchParams({ a: 'b' }),
    });
    strictEqual(response.status, 200);
    strictEqual(response.body, 'true');
  });

  it('should abort the query of a plugin when the client disconnects', async () => {
    await using endpoint = await startFakeSparqlEndpoint(neverAnswer);
    const plugin: TrifidPlugin = async ({ query }) => ({
      routeHandler: async () => async (request, reply) => {
        const result = await query('ASK {}', { ask: true, signal: getRequestSignal(request) });
        reply.send(String(result));
      },
    });
    await using instance = await startTestInstance(
      { ask: { module: plugin, paths: ['/ask'], methods: ['GET'] } },
      { config: { globals: { endpoints: { default: { url: endpoint.url } } } } },
    );

    const controller = new AbortController();
    const response = fetch(`${instance.url}/ask`, { signal: controller.signal });
    const request = await firstRequest(endpoint.requests);
    controller.abort();

    await rejects(response, { name: 'AbortError' });
    await clientWentAway(request);
  });
});
