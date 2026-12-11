import { once } from 'node:events';
import { describe, it } from 'node:test';
import { deepStrictEqual, match, ok, rejects, strictEqual, throws } from 'node:assert';

import {
  assertRejection,
  createFakeLogger,
  createPluginArgument,
  fetchText,
  getListenerURL,
  startFakeSparqlEndpoint,
  startTestInstance,
} from '../lib/testing/index.ts';

import type { FastifyInstance } from 'fastify';

import type { TrifidPlugin } from '../types/index.ts';

const helloPlugin: TrifidPlugin = async ({ config }) => ({
  defaultConfiguration: async () => ({ methods: ['GET'], paths: ['/hello'] }),
  routeHandler: async () => async (_request, reply) => {
    reply.type('text/plain; charset=utf-8').send(`hello ${config.name ?? 'world'}`);
  },
});

const cookiesPlugin: TrifidPlugin = async () => ({
  defaultConfiguration: async () => ({ methods: ['GET'], paths: ['/cookies'] }),
  routeHandler: async () => async (_request, reply) => {
    reply.setCookie('first', '1').setCookie('second', '2').send('ok');
  },
});

const hostPlugin: TrifidPlugin = async () => ({
  defaultConfiguration: async () => ({ methods: ['GET'], paths: ['/host'] }),
  routeHandler: async () => async (request, reply) => {
    reply.type('text/plain').send(request.host);
  },
});

describe('trifid-core/test', () => {
  describe('assertRejection', () => {
    it('should pass when the promise rejects', async () => {
      await assertRejection(Promise.reject(new Error('boom')));
    });

    it('should check the error message', async () => {
      await assertRejection(Promise.reject(new Error('boom')), 'boom');
      await assertRejection(Promise.reject(new Error('big boom')), /boom/);
      await rejects(assertRejection(Promise.reject(new Error('boom')), 'bang'));
      await rejects(assertRejection(Promise.reject(new Error('boom')), /bang/));
    });

    it('should fail when the promise resolves', async () => {
      await rejects(assertRejection(Promise.resolve()));
    });
  });

  describe('startTestInstance', () => {
    it('should start an instance with the given plugins', async () => {
      await using instance = await startTestInstance({
        hello: { module: helloPlugin, config: { name: 'test' } },
      });
      match(instance.url, /^http:\/\/127\.0\.0\.1:\d+$/);

      const response = await instance.fetch('/hello');
      strictEqual(response.status, 200);
      strictEqual(response.contentType, 'text/plain');
      strictEqual(response.body, 'hello test');
    });

    it('should listen on the given address', async () => {
      await using instance = await startTestInstance(
        { hello: { module: helloPlugin } },
        { host: '::1' },
      );
      match(instance.url, /^http:\/\/\[::1\]:\d+$/);

      strictEqual((await instance.fetch('/hello')).body, 'hello world');
    });

    it('should serve the instance under a subpath', async () => {
      await using instance = await startTestInstance(
        { hello: { module: helloPlugin } },
        { subpath: '/sub' },
      );

      strictEqual((await instance.fetch('/sub/hello')).body, 'hello world');
      strictEqual((await instance.fetch('/hello')).status, 404);
    });

    it('should merge the additional configuration', async () => {
      await using instance = await startTestInstance(
        { hello: { module: helloPlugin } },
        { config: { globals: { name: 'from globals' } } },
      );

      strictEqual((await instance.fetch('/hello')).body, 'hello from globals');
    });

    it('should close only once', async () => {
      const instance = await startTestInstance();
      await instance.close();
      await instance.close();
      await rejects(fetch(`${instance.url}/`));
    });
  });

  describe('getListenerURL', () => {
    /**
     * A server that only knows its addresses.
     *
     * @param addresses The addresses of the server.
     * @returns The server.
     */
    const serverWith = (addresses: unknown[]) =>
      ({ addresses: () => addresses }) as FastifyInstance;

    it('should give the URL of the first address', () => {
      strictEqual(
        getListenerURL(
          serverWith([
            { address: '127.0.0.1', port: 8080, family: 'IPv4' },
            { address: '::1', port: 8080, family: 'IPv6' },
          ]),
        ),
        'http://127.0.0.1:8080',
      );
    });

    it('should put an IPv6 address in brackets', () => {
      strictEqual(
        getListenerURL(serverWith([{ address: '::1', port: 8080, family: 'IPv6' }])),
        'http://[::1]:8080',
      );
    });

    it('should give a socket path as it is', () => {
      strictEqual(getListenerURL(serverWith(['/run/trifid.sock'])), '/run/trifid.sock');
    });

    it('should fail when the server does not listen', () => {
      throws(() => getListenerURL(serverWith([])), /^Error: The listener is not listening$/);
    });
  });

  describe('fetchText', () => {
    it('should give the Set-Cookie headers, one per cookie', async () => {
      await using instance = await startTestInstance({ cookies: { module: cookiesPlugin } });

      const response = await instance.fetch('/cookies');
      deepStrictEqual(
        response.setCookies.map((cookie) => cookie.split(';')[0]),
        ['first=1', 'second=2'],
      );
    });

    it('should send the given Host header', async () => {
      await using instance = await startTestInstance({ host: { module: hostPlugin } });

      const response = await instance.fetch('/host?a=1', { host: 'example.com:8080' });
      strictEqual(response.status, 200);
      strictEqual(response.body, 'example.com:8080');
      strictEqual(response.contentType, 'text/plain');
      strictEqual(response.url, `${instance.url}/host?a=1`);
    });

    it('should send a body with the given Host header', async () => {
      await using endpoint = await startFakeSparqlEndpoint();

      await fetchText(endpoint.url, {
        method: 'POST',
        host: 'example.com',
        body: new URLSearchParams({ query: 'ASK {}' }),
      });
      strictEqual(endpoint.requests[0]?.headers.host, 'example.com');
      strictEqual(endpoint.requests[0]?.query, 'ASK {}');
    });

    it('should read the body and parse JSON', async () => {
      await using endpoint = await startFakeSparqlEndpoint(() => ({
        contentType: 'application/sparql-results+json; charset=utf-8',
        body: '{"boolean":true}',
      }));

      const response = await fetchText(endpoint.url);
      strictEqual(response.contentType, 'application/sparql-results+json');
      deepStrictEqual(response.json(), { boolean: true });
    });
  });

  describe('startFakeSparqlEndpoint', () => {
    it('should answer with an empty response by default', async () => {
      await using endpoint = await startFakeSparqlEndpoint();

      const response = await fetchText(endpoint.url);
      strictEqual(response.status, 200);
      strictEqual(response.body, '');
    });

    it('should record the query, whatever the way it is sent', async () => {
      await using endpoint = await startFakeSparqlEndpoint();
      const query = 'ASK { ?s ?p ?o }';

      await fetchText(`${endpoint.url}?query=${encodeURIComponent(query)}`);
      await fetchText(endpoint.url, { method: 'POST', body: new URLSearchParams({ query }) });
      await fetchText(endpoint.url, {
        method: 'POST',
        headers: { 'content-type': 'application/sparql-query' },
        body: query,
      });

      deepStrictEqual(
        endpoint.requests.map(({ method, query }) => [method, query]),
        [
          ['GET', query],
          ['POST', query],
          ['POST', query],
        ],
      );

      endpoint.reset();
      strictEqual(endpoint.requests.length, 0);
    });

    it('should change its response and stream it', async () => {
      await using endpoint = await startFakeSparqlEndpoint();
      endpoint.respond(({ query }) => ({
        status: 201,
        contentType: 'text/turtle',
        body: [query, ' streamed'],
      }));

      const response = await fetchText(`${endpoint.url}?query=hello`);
      strictEqual(response.status, 201);
      strictEqual(response.contentType, 'text/turtle');
      strictEqual(response.body, 'hello streamed');
    });

    it('should abort the signal of a request when the client goes away', async () => {
      const controller = new AbortController();
      const { promise: sawAbort, resolve } = Promise.withResolvers<void>();
      await using endpoint = await startFakeSparqlEndpoint(async (request) => {
        controller.abort();
        await once(request.signal, 'abort');
        resolve();
        return {};
      });

      await rejects(fetchText(endpoint.url, { signal: controller.signal }), { name: 'AbortError' });
      await sawAbort;
      strictEqual(endpoint.requests[0]?.signal.aborted, true);
    });

    it('should not abort the signal of a request that was answered', async () => {
      await using endpoint = await startFakeSparqlEndpoint();

      await fetchText(endpoint.url);
      strictEqual(endpoint.requests[0]?.signal.aborted, false);
    });

    it('should answer with a 500 when the handler fails', async () => {
      await using endpoint = await startFakeSparqlEndpoint(() => {
        throw new Error('handler failed');
      });

      const response = await fetchText(endpoint.url);
      strictEqual(response.status, 500);
      strictEqual(response.body, 'The handler of the fake SPARQL endpoint failed');
      strictEqual(endpoint.errors.length, 1);
      match(String(endpoint.errors[0]), /handler failed/);

      endpoint.reset();
      strictEqual(endpoint.errors.length, 0);
    });
  });

  describe('createFakeLogger', () => {
    it('should record the messages by level, including from child loggers', () => {
      const { logger, messages } = createFakeLogger();
      logger.info('first');
      logger.child({}).warn({ key: 'value' }, 'second');
      logger.error(new Error('third'));

      deepStrictEqual(messages.info, ['first']);
      deepStrictEqual(messages.warn, ['{"key":"value"} second']);
      deepStrictEqual(messages.error, ['third']);
      deepStrictEqual(messages.debug, []);
    });
  });

  describe('createPluginArgument', () => {
    it('should give a complete argument, with overrides', async () => {
      const argument = createPluginArgument({ config: { name: 'test' } });

      deepStrictEqual(argument.config, { name: 'test' });
      strictEqual(argument.subpath, '/');
      strictEqual(argument.getInstanceUrl(), 'http://localhost/');
      strictEqual(
        createPluginArgument({ subpath: '/sub/' }).getInstanceUrl(),
        'http://localhost/sub/',
      );
      strictEqual(
        await argument.render({} as Parameters<typeof argument.render>[0], 'template', {}),
        '',
      );
      await rejects(argument.query('ASK {}'), /No SPARQL endpoint/);
      ok(argument.trifidEvents);
    });

    it('should explain that the server is not available', () => {
      const argument = createPluginArgument();
      throws(() => argument.server.log, /startTestInstance/);
    });

    it('should be enough to call a plugin directly', async () => {
      const plugin = await helloPlugin(createPluginArgument());
      ok(plugin?.routeHandler);
    });
  });
});
