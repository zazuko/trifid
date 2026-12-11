import { deepStrictEqual, rejects } from 'node:assert';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { describe, it } from 'node:test';

import type { AddressInfo } from 'node:net';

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

  for (const format of ['ttl', 'xml', 'trig', 'jsonld', 'nt']) {
    it(`should not fail when the client goes away while the description is read (${format})`, async () => {
      // The endpoint says that the resource exists, then sends a part of its
      // description, and never finishes, until the renderer closes the request
      const endpointClosed = Promise.withResolvers<void>();
      const describeStarted = Promise.withResolvers<void>();
      const server = createServer((request, response) => {
        const query =
          new URL(request.url ?? '/', 'http://localhost').searchParams.get('query') ?? '';
        if (query.startsWith('ASK')) {
          response.writeHead(200, { 'content-type': 'application/sparql-results+json' });
          response.end(JSON.stringify({ head: {}, boolean: true }));
          return;
        }
        response.writeHead(200, { 'content-type': 'application/n-triples' });
        response.write('<http://example.org/person/amy> <http://schema.org/name> "Amy" .\n');
        request.socket.once('close', () => endpointClosed.resolve());
        describeStarted.resolve();
      });
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      await using _server = {
        [Symbol.asyncDispose]: async () => {
          server.closeAllConnections();
          server.close();
          await once(server, 'close');
        },
      };
      const { logger, messages } = createFakeLogger();
      await using instance = await startTestInstance(
        {
          entityRenderer: {
            module: async (trifid) => entityRendererTrifidPlugin({ ...trifid, logger }),
          },
        },
        {
          config: {
            globals: {
              endpoints: {
                default: {
                  url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/query`,
                },
              },
            },
          },
        },
      );

      const controller = new AbortController();
      const response = instance.fetch(`/person/amy?format=${format}`, {
        signal: controller.signal,
      });
      await describeStarted.promise;
      controller.abort();

      await rejects(response, { name: 'AbortError' });
      await endpointClosed.promise;
      // Give the renderer the time to see the aborted description: an error left
      // without a listener would end the process here
      await new Promise((resolve) => setTimeout(resolve, 50));
      deepStrictEqual(messages.error, []);
    });
  }
});
