import { once } from 'node:events';
import { request } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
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
 *
 * The handler returns `reply`: an async handler that only calls `reply.send`
 * sends an empty body once the response is compressed.
 */
const echoPlugin: TrifidPlugin = async () => ({
  routeHandler: async () => async (request, reply) => {
    reply.send({ type: typeof request.body, body: request.body });
    return reply;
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

  describe('not found, once the client is gone', () => {
    it('should resolve the `notFound` promise', async () => {
      let state = 'not called';
      const { promise: done, resolve } = Promise.withResolvers<void>();
      const plugin: TrifidPlugin = async ({ notFound }) => ({
        routeHandler: async () => async (request, reply) => {
          // Wait until the client is gone
          await new Promise((resolveClose) => {
            if (reply.raw.destroyed) {
              resolveClose(undefined);
            } else {
              reply.raw.once('close', resolveClose);
            }
          });
          state = 'pending';
          await Promise.race([
            notFound(request, reply).then(() => {
              state = 'resolved';
            }),
            new Promise((resolveTimeout) => setTimeout(resolveTimeout, 2000)),
          ]);
          resolve();
        },
      });
      await using instance = await startTestInstance({
        gone: { module: plugin, paths: ['/gone'], methods: ['GET'] },
      });

      const controller = new AbortController();
      const response = instance.fetch('/gone', { signal: controller.signal });
      setTimeout(() => controller.abort(), 100);
      await response.catch(() => {});
      await done;

      strictEqual(state, 'resolved');
    });
  });

  describe('plugins', () => {
    it('should disable a built-in plugin set to `null`', async () => {
      await using enabled = await start();
      strictEqual((await enabled.fetch('/healthz')).status, 200);

      await using disabled = await start({ config: { plugins: { health: null } } });
      strictEqual((await disabled.fetch('/healthz')).status, 404);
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

    it('should read a character split between two chunks of the body', async () => {
      await using instance = await start();
      const bytes = new TextEncoder().encode('ASK { ?s ?p "é" }');
      const middle = bytes.indexOf(0xc3) + 1;

      const response = await instance.fetch('/echo', {
        method: 'POST',
        headers: { 'content-type': 'application/sparql-query' },
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(bytes.slice(0, middle));
            controller.enqueue(bytes.slice(middle));
            controller.close();
          },
        }),
        duplex: 'half',
      } as RequestInit);

      deepStrictEqual(response.json(), { type: 'string', body: 'ASK { ?s ?p "é" }' });
    });

    it('should answer a body that cannot be parsed with a 400', async () => {
      await using instance = await start();

      const response = await instance.fetch('/echo', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{ not json',
      });

      strictEqual(response.status, 400);
      strictEqual(response.body, 'Bad Request');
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

    it('should apply the body limit to `application/sparql-query` bodies', async () => {
      await using instance = await start({ config: { server: { options: { bodyLimit: 20 } } } });
      const send = (body: string) =>
        instance.fetch('/echo', {
          method: 'POST',
          headers: { 'content-type': 'application/sparql-query' },
          body,
        });

      const large = await send('SELECT * WHERE { ?s ?p ?o }');
      strictEqual(large.status, 413);
      strictEqual(large.body, 'Payload Too Large');

      const small = await send('ASK {}');
      deepStrictEqual(small.json(), { type: 'string', body: 'ASK {}' });
    });

    it('should accept bodies up to 25 MiB by default', async () => {
      await using instance = await start();
      const send = (size: number) =>
        instance.fetch('/echo', {
          method: 'POST',
          headers: { 'content-type': 'application/sparql-query' },
          body: `# ${'a'.repeat(size - 2)}`,
        });

      const accepted = await send(2 * 1024 * 1024);
      strictEqual(accepted.status, 200);
      strictEqual((accepted.json() as { body: string }).body.length, 2 * 1024 * 1024);

      // The server answers as soon as it reads the length of the body, and
      // closes the connection: only the start of the body is sent, as the
      // rest could not be written anyway
      const tooLarge = request(new URL('/echo', instance.url), {
        method: 'POST',
        headers: {
          'content-type': 'application/sparql-query',
          'content-length': String(25 * 1024 * 1024 + 1),
        },
      });
      tooLarge.on('error', () => {});
      tooLarge.write('# ');
      const [response] = (await once(tooLarge, 'response')) as [IncomingMessage];
      response.resume();
      strictEqual(response.statusCode, 413);
      tooLarge.destroy();
    });

    it('should not decompress the request bodies', async () => {
      await using instance = await start();
      const query = `# ${'a'.repeat(1024 * 1024)}`;
      const compressed = gzipSync(query);

      // The body is read as it was sent: the compressed bytes, not the query
      const sparql = await instance.fetch('/echo', {
        method: 'POST',
        headers: { 'content-type': 'application/sparql-query', 'content-encoding': 'gzip' },
        body: compressed,
      });
      strictEqual(sparql.status, 200);
      const { body } = sparql.json() as { body: string };
      strictEqual(body, compressed.toString('utf8'));
      ok(body.length < query.length / 100);

      // A compressed JSON body cannot be parsed
      const json = await instance.fetch('/echo', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-encoding': 'gzip' },
        body: gzipSync(JSON.stringify({ a: 'b' })),
      });
      strictEqual(json.status, 400);
      strictEqual(json.body, 'Bad Request');
    });

    it('should compress the responses', async () => {
      await using instance = await start();
      const query = `# ${'a'.repeat(4096)}`;
      const response = await new Promise<IncomingMessage>((resolve, reject) => {
        const req = request(new URL('/echo', instance.url), {
          method: 'POST',
          headers: {
            'content-type': 'application/sparql-query',
            'accept-encoding': 'gzip',
          },
        });
        req.on('response', resolve);
        req.on('error', reject);
        req.end(query);
      });
      strictEqual(response.headers['content-encoding'], 'gzip');
      const chunks: Buffer[] = [];
      for await (const chunk of response) {
        chunks.push(chunk as Buffer);
      }
      deepStrictEqual(JSON.parse(gunzipSync(Buffer.concat(chunks)).toString('utf8')), {
        type: 'string',
        body: query,
      });
    });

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
