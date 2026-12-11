import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { deepStrictEqual, match, notStrictEqual, ok, strictEqual } from 'node:assert';

import { defaultPort } from '../lib/config/default.ts';
import { startTestInstance } from '../lib/testing/index.ts';

import type { TestInstanceOptions } from '../lib/testing/index.ts';
import type { TrifidPlugin } from '../types/index.ts';

const templateDir = join(dirname(fileURLToPath(import.meta.url)), 'support', 'template');

/**
 * A plugin that answers with the `notFound` function it is given.
 */
const notFoundPlugin: TrifidPlugin = async ({ notFound }) => ({
  routeHandler: async () => async (request, reply) => {
    await notFound(request, reply);
  },
});

/**
 * A plugin that sends back the body of the request, and its type.
 */
const echoPlugin: TrifidPlugin = async () => ({
  routeHandler: async () => async (request, reply) => {
    reply.send({ type: typeof request.body, body: request.body });
  },
});

/**
 * Start an instance with the `notFound` plugin on `/missing`, and the echo
 * plugin on `/echo`.
 *
 * @param options The options of the instance.
 * @returns The started instance.
 */
const start = (options?: TestInstanceOptions) =>
  startTestInstance(
    {
      notFound: { module: notFoundPlugin, paths: ['/missing'], methods: ['GET'] },
      echo: { module: echoPlugin, paths: ['/echo'], methods: ['POST'] },
    },
    options,
  );

describe('trifid instance', () => {
  describe('not found', () => {
    it('should answer in plain text by default', async () => {
      await using instance = await start();
      const response = await instance.fetch('/unknown', { headers: { accept: '*/*' } });

      strictEqual(response.status, 404);
      strictEqual(response.contentType, 'text/plain');
      strictEqual(response.body, 'Not Found\n');
    });

    it('should answer in JSON when it is preferred', async () => {
      await using instance = await start();
      const response = await instance.fetch('/unknown', {
        headers: { accept: 'application/json' },
      });

      strictEqual(response.status, 404);
      strictEqual(response.contentType, 'application/json');
      deepStrictEqual(response.json(), { success: false, message: 'Not found', status: 404 });
    });

    it('should answer with an HTML page that escapes the path and links to the subpath', async () => {
      await using instance = await start({ subpath: '/sub' });
      const response = await instance.fetch('/sub/unknown?a=1', {
        headers: { accept: 'text/html' },
      });

      strictEqual(response.status, 404);
      strictEqual(response.contentType, 'text/html');
      match(response.body, /<title>Not Found<\/title>/);
      match(response.body, /<span class="trifid-error-path">\/sub\/unknown\?a&#x3D;1<\/span>/);
      match(response.body, /href="\/sub\/"/);
    });

    it('should answer with an error when the page cannot be rendered', async () => {
      await using instance = await start({
        config: { template: { files: { main: join(templateDir, 'broken-layout.hbs') } } },
      });
      const response = await instance.fetch('/unknown', { headers: { accept: 'text/html' } });

      strictEqual(response.status, 500);
      strictEqual(response.body, 'Internal Server Error');
    });

    it('should be given to the plugins', async () => {
      await using instance = await start();

      const text = await instance.fetch('/missing', { headers: { accept: '*/*' } });
      strictEqual(text.status, 404);
      strictEqual(text.body, 'Not Found\n');

      const json = await instance.fetch('/missing', { headers: { accept: 'application/json' } });
      strictEqual(json.status, 404);
      deepStrictEqual(json.json(), { success: false, message: 'Not found', status: 404 });

      const html = await instance.fetch('/missing', { headers: { accept: 'text/html' } });
      strictEqual(html.status, 404);
      match(html.body, /<span class="trifid-error-path">\/missing<\/span>/);
    });
  });

  describe('request bodies', () => {
    it('should read an `application/sparql-query` body as a string', async () => {
      await using instance = await start();
      const query = 'SELECT * WHERE { ?s ?p "é" }';

      const response = await instance.fetch('/echo', {
        method: 'POST',
        headers: { 'content-type': 'application/sparql-query' },
        body: query,
      });

      strictEqual(response.status, 200);
      deepStrictEqual(response.json(), { type: 'string', body: query });
    });

    it('should read a form body', async () => {
      await using instance = await start();

      const response = await instance.fetch('/echo', {
        method: 'POST',
        body: new URLSearchParams({ query: 'ASK {}' }),
      });

      deepStrictEqual(response.json(), { type: 'object', body: { query: 'ASK {}' } });
    });
  });

  describe('server configuration', () => {
    it('should give the server options to Fastify', async () => {
      await using strict = await start();
      strictEqual((await strict.fetch('/healthz/')).status, 404);

      await using lenient = await start({
        config: { server: { options: { routerOptions: { ignoreTrailingSlash: true } } } },
      });
      strictEqual((await lenient.fetch('/healthz/')).body, 'OK\n');
    });

    // The `application/sparql-query` parser reads the raw payload itself, so
    // Fastify does not apply the `bodyLimit` to it
    it(
      'should apply the body limit to `application/sparql-query` bodies',
      { todo: true },
      async () => {
        await using instance = await start({ config: { server: { options: { bodyLimit: 20 } } } });

        const large = await instance.fetch('/echo', {
          method: 'POST',
          headers: { 'content-type': 'application/sparql-query' },
          body: 'SELECT * WHERE { ?s ?p ?o }',
        });
        // Any error is answered with a 500 by the errors handler
        notStrictEqual(large.status, 200);
      },
    );

    it('should listen on a random port when the port is the string `0`', async () => {
      await using instance = await start({
        config: { server: { listener: { port: '0', host: '127.0.0.1' } } },
      });

      const port = Number(new URL(instance.url).port);
      ok(port > 0);
      notStrictEqual(port, defaultPort);
      strictEqual((await instance.fetch('/healthz')).body, 'OK\n');
    });
  });
});
