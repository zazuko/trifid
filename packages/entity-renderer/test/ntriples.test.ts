import { strictEqual } from 'node:assert';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { describe, it } from 'node:test';

import { parsers } from '@rdfjs/formats-common';
import { createFakeLogger, startTestInstance } from 'trifid-core/test';

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import entityRendererTrifidPlugin from '../index.ts';
import { streamNTriples } from '../lib/ntriples.ts';

/**
 * Parse N-Quads, as the entity renderer does with the response of the endpoint.
 *
 * @param nquads The N-Quads.
 * @returns The source stream and the quads parsed from it.
 */
const parse = (nquads: string | string[]) => {
  const source = Readable.from(Array.isArray(nquads) ? nquads : [nquads]);
  return { source, quads: parsers.import('application/n-quads', source) };
};

describe('streamNTriples', () => {
  it('should write the triples of all the graphs, without their graph names', async () => {
    const { source, quads } = parse(
      [
        '<http://example.org/s> <http://example.org/p> "a \\"quoted\\" value"@en <http://example.org/g> .',
        '<http://example.org/s> <http://example.org/p> _:b0 .',
        '_:b0 <http://example.org/p> "1"^^<http://www.w3.org/2001/XMLSchema#integer> <http://example.org/g> .',
        '',
      ].join('\n'),
    );

    const output = await text(await streamNTriples(quads, source));

    const lines = output.split('\n');
    strictEqual(lines.length, 4);
    strictEqual(
      lines[0],
      '<http://example.org/s> <http://example.org/p> "a \\"quoted\\" value"@en .',
    );
    strictEqual(lines[1]?.startsWith('<http://example.org/s> <http://example.org/p> _:'), true);
    strictEqual(
      lines[2]?.endsWith(
        ' <http://example.org/p> "1"^^<http://www.w3.org/2001/XMLSchema#integer> .',
      ),
      true,
    );
    strictEqual(lines[3], '');
    strictEqual(output.includes('<http://example.org/g>'), false);
  });

  it('should write nothing for an empty description', async () => {
    const { source, quads } = parse('');
    strictEqual(await text(await streamNTriples(quads, source)), '');
  });

  it('should gather the lines of large descriptions in chunks', async () => {
    const lines = Array.from(
      { length: 2000 },
      (_, index) => `<http://example.org/s> <http://example.org/p> "${index}" .\n`,
    );
    const { source, quads } = parse(lines.join(''));

    const chunks: string[] = [];
    for await (const chunk of await streamNTriples(quads, source)) {
      chunks.push(String(chunk));
    }

    strictEqual(chunks.join(''), lines.join(''));
    // Far fewer chunks than lines, and none much larger than 16 KiB
    strictEqual(chunks.length < 20, true, `${chunks.length} chunks`);
    strictEqual(
      chunks.every((chunk) => chunk.length < 17 * 1024),
      true,
    );
  });

  it('should destroy the source when the output is destroyed', async () => {
    // A source that never ends, as an endpoint that is still sending
    const source = new Readable({ read() {} });
    source.push('<http://example.org/s> <http://example.org/p> "first" .\n');
    const quads = parsers.import('application/n-quads', source);

    const output = await streamNTriples(quads, source);
    const [first] = await once(output, 'data');
    strictEqual(String(first), '<http://example.org/s> <http://example.org/p> "first" .\n');

    const closed = once(source, 'close');
    output.destroy();
    await closed;
    strictEqual(source.destroyed, true);
  });
});

/**
 * Start an endpoint that says that every resource exists, and answers the
 * describe query with the given handler.
 *
 * @param describe Write the description of the resource.
 * @returns The URL of the endpoint, and a function to close it.
 */
const startEndpoint = async (
  describe: (request: IncomingMessage, response: ServerResponse) => void,
) => {
  const server = createServer((request, response) => {
    const query = new URL(request.url ?? '/', 'http://localhost').searchParams.get('query') ?? '';
    if (query.startsWith('ASK')) {
      response.writeHead(200, { 'content-type': 'application/sparql-results+json' });
      response.end(JSON.stringify({ head: {}, boolean: true }));
      return;
    }
    response.writeHead(200, { 'content-type': 'application/n-quads' });
    describe(request, response);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/query`,
    [Symbol.asyncDispose]: async () => {
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    },
  };
};

/**
 * Start an instance with the entity renderer, on the given endpoint.
 *
 * @param endpointUrl The URL of the endpoint.
 * @returns The instance, and the messages it logged.
 */
const startInstance = async (endpointUrl: string) => {
  const { logger, messages } = createFakeLogger();
  const instance = await startTestInstance(
    {
      entityRenderer: {
        module: async (trifid) => entityRendererTrifidPlugin({ ...trifid, logger }),
      },
    },
    { config: { globals: { endpoints: { default: { url: endpointUrl } } } } },
  );
  return { instance, messages };
};

const first = '<http://example.org/s> <http://example.org/p> "first" <http://example.org/g> .\n';
const last = '<http://example.org/s> <http://example.org/p> "last" .\n';

describe('@zazuko/trifid-entity-renderer N-Triples streaming', () => {
  it('should send the triples while the endpoint is still sending the description', async () => {
    let finish = () => {};
    await using endpoint = await startEndpoint((_request, response) => {
      response.write(first);
      finish = () => response.end(last);
    });
    const { instance, messages } = await startInstance(endpoint.url);
    await using _instance = instance;

    const response = await fetch(new URL('/person/amy?format=nt', instance.url), {
      headers: { 'accept-encoding': 'identity' },
    });
    strictEqual(response.status, 200);
    strictEqual(response.headers.get('content-type')?.startsWith('application/n-triples'), true);

    // The first triple arrives before the endpoint has finished
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    const { value } = await reader.read();
    strictEqual(decoder.decode(value), '<http://example.org/s> <http://example.org/p> "first" .\n');

    finish();
    let rest = '';
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      rest += decoder.decode(chunk.value, { stream: true });
    }
    strictEqual(rest, last);
    strictEqual(messages.error.length, 0);
  });

  it('should stop reading from the endpoint when the client goes away', async () => {
    const endpointClosed = Promise.withResolvers<void>();
    await using endpoint = await startEndpoint((request, response) => {
      response.write(first);
      // The endpoint never finishes, until the renderer closes the request
      request.socket.once('close', () => endpointClosed.resolve());
    });
    const { instance, messages } = await startInstance(endpoint.url);
    await using _instance = instance;

    const controller = new AbortController();
    const response = await fetch(new URL('/person/amy?format=nt', instance.url), {
      headers: { 'accept-encoding': 'identity' },
      signal: controller.signal,
    });
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    await reader.read();
    controller.abort();

    await endpointClosed.promise;
    strictEqual(messages.error.length, 0);
  });
});
