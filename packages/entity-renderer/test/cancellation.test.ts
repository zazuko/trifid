import { deepStrictEqual, rejects } from 'node:assert';
import { once } from 'node:events';
import { describe, it } from 'node:test';

import { createFakeLogger, startFakeSparqlEndpoint, startTestInstance } from 'trifid-core/test';
import type { FakeSparqlRequest } from 'trifid-core/test';

import entityRendererTrifidPlugin from '../index.ts';

/**
 * Wait until the endpoint has received the given number of requests.
 *
 * @param requests The requests received by the endpoint.
 * @param count The number of requests to wait for.
 * @returns The last of them.
 */
const nthRequest = async (requests: FakeSparqlRequest[], count: number) => {
  while (requests.length < count) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  return requests[count - 1] as FakeSparqlRequest;
};

describe('@zazuko/trifid-entity-renderer query cancellation', () => {
  it('should abort the queries when the client goes away', async () => {
    // The endpoint says that the resource exists, then never sends its description
    await using endpoint = await startFakeSparqlEndpoint(async (request) => {
      if (request.query.startsWith('ASK')) {
        return {
          contentType: 'application/sparql-results+json',
          body: JSON.stringify({ head: {}, boolean: true }),
        };
      }
      await once(request.signal, 'abort');
      return {};
    });
    const { logger, messages } = createFakeLogger();
    await using instance = await startTestInstance(
      {
        entityRenderer: {
          module: async (trifid) => entityRendererTrifidPlugin({ ...trifid, logger }),
        },
      },
      { config: { globals: { endpoints: { default: { url: endpoint.url } } } } },
    );

    const controller = new AbortController();
    const response = instance.fetch('/person/amy', {
      headers: { accept: 'text/html' },
      signal: controller.signal,
    });
    const describeRequest = await nthRequest(endpoint.requests, 2);
    controller.abort();

    await rejects(response, { name: 'AbortError' });
    if (!describeRequest.signal.aborted) {
      await once(describeRequest.signal, 'abort');
    }
    // The aborted query is not an error of the renderer
    deepStrictEqual(messages.error, []);
  });
});
