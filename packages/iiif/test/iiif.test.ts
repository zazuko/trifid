import { createServer } from 'node:http';
import { rejects, strictEqual } from 'node:assert';
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';

import trifidCore, { getListenerURL } from 'trifid-core';

import trifidPluginFactory from '../index.ts';

import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { FastifyInstance } from 'fastify';

describe('@zazuko/trifid-plugin-iiif', () => {
  describe('Trifid plugin', () => {
    it('should throw an error if no endpoint parameter is provided', async () => {
      await rejects(
        // @ts-expect-error -- deliberately called without the required plugin argument
        trifidPluginFactory({}),
        { message: 'missing endpointUrl parameter' },
      );
    });
  });

  describe('Trifid instance', () => {
    let trifidListener: FastifyInstance;

    // A local SPARQL endpoint: it answers `false` to every ASK query, or fails
    let endpointFails = false;
    let endpoint: Server;
    let endpointUrl: string;

    before(async () => {
      endpoint = createServer((req, res) => {
        req.resume();
        req.on('end', () => {
          if (endpointFails) {
            res.writeHead(500, { 'content-type': 'text/plain' });
            res.end('Endpoint error');
            return;
          }
          res.writeHead(200, { 'content-type': 'application/sparql-results+json' });
          res.end(JSON.stringify({ head: {}, boolean: false }));
        });
      });
      await new Promise<void>((resolve) => endpoint.listen(0, '127.0.0.1', resolve));
      endpointUrl = `http://127.0.0.1:${(endpoint.address() as AddressInfo).port}/query`;
    });

    after(async () => {
      await new Promise((resolve) => endpoint.close(resolve));
    });

    beforeEach(async () => {
      endpointFails = false;
      const trifidServer = await trifidCore(
        {
          server: {
            listener: {
              port: 0,
            },
            logLevel: 'warn',
          },
        },
        {
          iiif: {
            module: trifidPluginFactory,
            config: {
              endpointUrl,
            },
          },
        },
      );
      trifidListener = await trifidServer.start();
    });

    afterEach(async () => {
      await trifidListener.close();
    });

    it('should 404', async () => {
      const res = await fetch(`${getListenerURL(trifidListener)}/iiif/`);
      await res.text(); // Just make sure that the stream is consumed
      strictEqual(res.status, 404);
    });

    it('should 404 for a resource that is not a manifest', async () => {
      const res = await fetch(
        `${getListenerURL(trifidListener)}/iiif/?uri=http://example.org/data`,
      );
      await res.text(); // Just make sure that the stream is consumed
      strictEqual(res.status, 404);
    });

    it('should answer with an error if the endpoint fails', async () => {
      endpointFails = true;
      const res = await fetch(
        `${getListenerURL(trifidListener)}/iiif/?uri=http://example.org/data`,
      );
      await res.text(); // Just make sure that the stream is consumed
      strictEqual(res.status, 500);
    });
  });
});
