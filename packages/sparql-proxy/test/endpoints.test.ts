import { createServer } from 'node:http';
import { describe, it, before, after, afterEach } from 'node:test';
import { equal, ok, match, doesNotMatch } from 'node:assert';
import trifidCore, { assertRejection, getListenerURL } from 'trifid-core';
import sparqlProxy from '../index.ts';

import type { AddressInfo } from 'node:net';
import type { IncomingHttpHeaders, Server } from 'node:http';
import type { FastifyInstance } from 'fastify';
import type { ConfigRecord } from 'trifid-core';

interface ReceivedRequest {
  headers: IncomingHttpHeaders;
  query: string;
}

interface FakeEndpoint {
  url: string;
  requests: ReceivedRequest[];
  server: Server;
}

/**
 * Start a fake SPARQL endpoint that answers every query with its own name,
 * and records the requests it receives.
 *
 * @param name Name returned in the body of every response.
 * @returns The fake endpoint.
 */
const startFakeEndpoint = async (name: string): Promise<FakeEndpoint> => {
  const requests: ReceivedRequest[] = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      requests.push({
        headers: req.headers,
        query: new URLSearchParams(body).get('query') || '',
      });
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end(name);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}/sparql`, requests, server };
};

describe('sparql-proxy with multiple endpoints', () => {
  let trifidListener: FastifyInstance | undefined;
  let defaultEndpoint: FakeEndpoint;
  let otherEndpoint: FakeEndpoint;

  const startTrifid = async (config: ConfigRecord) => {
    const server = await trifidCore(
      {
        server: {
          listener: {
            port: 0,
          },
          logLevel: 'warn',
        },
      },
      {
        sparqlProxy: {
          module: sparqlProxy,
          config: {
            serviceDescriptionWorkerUrl: new URL('./support/workerDouble.js', import.meta.url),
            serviceDescriptionTimeout: 1000,
            ...config,
          },
        },
      },
    );

    trifidListener = await server.start();
    return getListenerURL(trifidListener);
  };

  const startWithEndpoints = async (config: ConfigRecord = {}) => {
    return await startTrifid({
      endpoints: {
        default: { url: defaultEndpoint.url },
        other: { url: otherEndpoint.url },
      },
      ...config,
    });
  };

  /**
   * Send a query to the proxy, and read the whole response.
   *
   * The body is always read: an unread body keeps the connection busy, and
   * closing the instance then waits for the keep-alive timeout (72 seconds).
   *
   * @param url URL of the instance.
   * @param params Query parameters.
   * @param cookie Value of the `cookie` header.
   * @returns Status, headers and body of the response.
   */
  const query = async (url: string, params: Record<string, string> = {}, cookie?: string) => {
    const search = new URLSearchParams({ query: 'ASK {}', ...params });
    const response = await fetch(`${url}/query?${search}`, {
      headers: cookie ? { cookie } : {},
    });
    const body = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      text: async () => body,
    };
  };

  before(async () => {
    defaultEndpoint = await startFakeEndpoint('default');
    otherEndpoint = await startFakeEndpoint('other');
  });

  after(async () => {
    defaultEndpoint.server.close();
    otherEndpoint.server.close();
  });

  afterEach(async () => {
    await trifidListener?.close();
    trifidListener = undefined;
    defaultEndpoint.requests.length = 0;
    otherEndpoint.requests.length = 0;
  });

  describe('configuration', () => {
    it('should start with the default endpoint only defined in `endpoints`', async () => {
      const url = await startWithEndpoints();

      const response = await query(url);

      equal(response.status, 200);
      equal(await response.text(), 'default');
    });

    it('should use `endpoints.default.url` over `endpointUrl`', async () => {
      const url = await startWithEndpoints({ endpointUrl: 'http://example.com/unused' });

      const response = await query(url);

      equal(await response.text(), 'default');
    });

    it('should keep `endpointUrl` if `endpoints.default.url` is not an absolute URL', async () => {
      const url = await startTrifid({
        endpointUrl: defaultEndpoint.url,
        endpoints: {
          default: { url: '/query' },
          other: { url: otherEndpoint.url },
        },
      });

      const response = await query(url);

      equal(await response.text(), 'default');
    });

    it('should throw if there is no default endpoint', async () => {
      return assertRejection(
        startTrifid({
          endpoints: {
            other: { url: otherEndpoint.url },
          },
        }),
      );
    });

    it('should throw if the default endpoint has no URL', async () => {
      return assertRejection(
        startTrifid({
          endpoints: {
            default: {},
            other: { url: otherEndpoint.url },
          },
        }),
      );
    });

    it('should throw if another endpoint has no URL', async () => {
      return assertRejection(
        startTrifid({
          endpoints: {
            default: { url: defaultEndpoint.url },
            other: {},
          },
        }),
      );
    });
  });

  describe('endpoint selection', () => {
    it('should use the default endpoint without any parameter or cookie', async () => {
      const url = await startWithEndpoints();

      const response = await query(url);

      equal(await response.text(), 'default');
      equal(response.headers.getSetCookie().length, 0);
      equal(defaultEndpoint.requests.length, 1);
      equal(otherEndpoint.requests.length, 0);
    });

    it('should use the endpoint from the `endpoint` query parameter and remember it in a cookie', async () => {
      const url = await startWithEndpoints();

      const response = await query(url, { endpoint: 'other' });

      equal(await response.text(), 'other');
      equal(defaultEndpoint.requests.length, 0);
      equal(otherEndpoint.requests.length, 1);

      const [cookie] = response.headers.getSetCookie();
      match(cookie ?? '', /^endpointName=other;/);
      match(cookie ?? '', /Path=\//);
      // One month, in seconds
      match(cookie ?? '', /Max-Age=2592000(;|$)/);
    });

    it('should use the endpoint from the `endpointName` cookie', async () => {
      const url = await startWithEndpoints();

      const response = await query(url, {}, 'endpointName=other');

      equal(await response.text(), 'other');
      // The cookie already has the right value, so it is not set again
      equal(response.headers.getSetCookie().length, 0);
    });

    it('should prefer the `endpoint` query parameter over the cookie', async () => {
      const url = await startWithEndpoints();

      const response = await query(url, { endpoint: 'default' }, 'endpointName=other');

      equal(await response.text(), 'default');
    });

    it('should clear the cookie when switching back to the default endpoint', async () => {
      const url = await startWithEndpoints();

      const response = await query(url, { endpoint: 'default' }, 'endpointName=other');

      const [cookie] = response.headers.getSetCookie();
      match(cookie ?? '', /^endpointName=;/);
    });

    it('should ignore unsupported characters in the endpoint name', async () => {
      const url = await startWithEndpoints();

      const response = await query(url, { endpoint: 'ot<h>er' });

      equal(await response.text(), 'other');
    });

    it('should return a 404 for an unknown endpoint', async () => {
      const url = await startWithEndpoints();

      const response = await query(url, { endpoint: 'unknown' });

      equal(response.status, 404);
      equal(defaultEndpoint.requests.length, 0);
      equal(otherEndpoint.requests.length, 0);
      // The unknown endpoint is not remembered, so that the following requests still work
      equal(response.headers.getSetCookie().length, 0);
    });

    it('should not change the cookie when requesting an unknown endpoint', async () => {
      const url = await startWithEndpoints();

      const response = await query(url, { endpoint: 'unknown' }, 'endpointName=other');

      equal(response.status, 404);
      equal(response.headers.getSetCookie().length, 0);
    });

    it('should ignore and clear a cookie with an unknown endpoint', async () => {
      const url = await startWithEndpoints();

      const response = await query(url, {}, 'endpointName=removed');

      equal(response.status, 200);
      equal(await response.text(), 'default');
      const [cookie] = response.headers.getSetCookie();
      match(cookie ?? '', /^endpointName=;/);
    });
  });

  describe('per-endpoint configuration', () => {
    it('should send the credentials and headers of the selected endpoint', async () => {
      const url = await startTrifid({
        endpoints: {
          default: {
            url: defaultEndpoint.url,
            username: 'admin1',
            password: 'secret1',
            headers: { 'X-Custom-Header': 'default-value' },
          },
          other: {
            url: otherEndpoint.url,
            username: 'admin2',
            password: 'secret2',
            headers: { 'X-Custom-Header': 'other-value' },
          },
        },
      });

      await query(url);
      await query(url, { endpoint: 'other' });

      const [defaultRequest] = defaultEndpoint.requests;
      const [otherRequest] = otherEndpoint.requests;
      ok(defaultRequest);
      ok(otherRequest);
      equal(
        defaultRequest.headers.authorization,
        `Basic ${Buffer.from('admin1:secret1').toString('base64')}`,
      );
      equal(defaultRequest.headers['x-custom-header'], 'default-value');
      equal(
        otherRequest.headers.authorization,
        `Basic ${Buffer.from('admin2:secret2').toString('base64')}`,
      );
      equal(otherRequest.headers['x-custom-header'], 'other-value');
    });

    it('should apply the rewriting configuration of the selected endpoint', async () => {
      const url = await startTrifid({
        endpoints: {
          default: { url: defaultEndpoint.url },
          other: {
            url: otherEndpoint.url,
            datasetBaseUrl: 'http://example.org/',
            rewrite: true,
          },
        },
      });
      const sparqlQuery = `DESCRIBE <${url}/thing>`;

      await query(url, { query: sparqlQuery });
      await query(url, { query: sparqlQuery, endpoint: 'other' });

      equal(defaultEndpoint.requests[0]?.query, sparqlQuery);
      equal(otherEndpoint.requests[0]?.query, 'DESCRIBE <http://example.org/thing>');
      doesNotMatch(otherEndpoint.requests[0]?.query ?? '', /127\.0\.0\.1/);
    });

    it('should apply the rewriting configuration of the default endpoint', async () => {
      const url = await startTrifid({
        endpoints: {
          default: {
            url: defaultEndpoint.url,
            datasetBaseUrl: 'http://example.org/',
            rewrite: true,
          },
          other: { url: otherEndpoint.url },
        },
      });
      const sparqlQuery = `DESCRIBE <${url}/thing>`;

      await query(url, { query: sparqlQuery });
      await query(url, { query: sparqlQuery, endpoint: 'other' });

      equal(defaultEndpoint.requests[0]?.query, 'DESCRIBE <http://example.org/thing>');
      // The other endpoints fall back to the top-level values, not to the ones of the default endpoint
      equal(otherEndpoint.requests[0]?.query, sparqlQuery);
    });

    it('should prefer the `datasetBaseUrl` of the default endpoint over the top-level one', async () => {
      const url = await startTrifid({
        datasetBaseUrl: 'http://top-level.example.org/',
        rewrite: true,
        endpoints: {
          default: {
            url: defaultEndpoint.url,
            datasetBaseUrl: 'http://example.org/',
          },
        },
      });

      await query(url, { query: `DESCRIBE <${url}/thing>` });

      equal(defaultEndpoint.requests[0]?.query, 'DESCRIBE <http://example.org/thing>');
    });

    it('should use the top-level rewriting configuration if the default endpoint does not override it', async () => {
      const url = await startTrifid({
        datasetBaseUrl: 'http://example.org/',
        rewrite: true,
        endpoints: {
          default: { url: defaultEndpoint.url },
          other: { url: otherEndpoint.url },
        },
      });
      const sparqlQuery = `DESCRIBE <${url}/thing>`;

      await query(url, { query: sparqlQuery });
      await query(url, { query: sparqlQuery, endpoint: 'other' });

      equal(defaultEndpoint.requests[0]?.query, 'DESCRIBE <http://example.org/thing>');
      equal(otherEndpoint.requests[0]?.query, 'DESCRIBE <http://example.org/thing>');
    });

    it('should let the default endpoint disable the rewrite toggle', async () => {
      const url = await startTrifid({
        endpoints: {
          default: {
            url: defaultEndpoint.url,
            datasetBaseUrl: 'http://example.org/',
            rewrite: true,
            allowRewriteToggle: false,
          },
          other: {
            url: otherEndpoint.url,
            datasetBaseUrl: 'http://example.org/',
            rewrite: true,
          },
        },
      });
      const sparqlQuery = `DESCRIBE <${url}/thing>`;

      await query(url, { query: sparqlQuery, rewrite: 'false' });
      await query(url, { query: sparqlQuery, rewrite: 'false', endpoint: 'other' });

      // The toggle is ignored by the default endpoint…
      equal(defaultEndpoint.requests[0]?.query, 'DESCRIBE <http://example.org/thing>');
      // …but still allowed by the other one, as the top-level `allowRewriteToggle` is `true`
      equal(otherEndpoint.requests[0]?.query, sparqlQuery);
    });
  });

  describe('rewrite toggle', () => {
    it('should reject `rewrite=true` if there is no `datasetBaseUrl`', async () => {
      const url = await startWithEndpoints();

      const response = await query(url, { rewrite: 'true' });

      equal(response.status, 400);
      match(await response.text(), /datasetBaseUrl/);
      equal(defaultEndpoint.requests.length, 0);
    });

    it('should accept `rewrite=true` if there is a `datasetBaseUrl`', async () => {
      const url = await startWithEndpoints({ datasetBaseUrl: 'http://example.org/' });
      const sparqlQuery = `DESCRIBE <${url}/thing>`;

      const response = await query(url, { query: sparqlQuery, rewrite: 'true' });

      equal(response.status, 200);
      equal(defaultEndpoint.requests[0]?.query, 'DESCRIBE <http://example.org/thing>');
    });

    it('should accept `rewrite=false` if there is no `datasetBaseUrl`', async () => {
      const url = await startWithEndpoints();

      const response = await query(url, { rewrite: 'false' });

      equal(response.status, 200);
    });
  });

  describe('trailing slash', () => {
    it('should keep the query string when redirecting a GET request', async () => {
      const url = await startWithEndpoints();
      const search = new URLSearchParams({ query: 'ASK { ?s ?p ?o }', endpoint: 'other' });

      const response = await fetch(`${url}/query/?${search}`, { redirect: 'manual' });
      await response.text();

      equal(response.status, 302);
      equal(response.headers.get('location'), `/query?${search}`);
    });

    it('should forward the query of a GET request to the selected endpoint', async () => {
      const url = await startWithEndpoints();
      const search = new URLSearchParams({ query: 'ASK { ?s ?p ?o }', endpoint: 'other' });

      const response = await fetch(`${url}/query/?${search}`);

      equal(response.status, 200);
      equal(await response.text(), 'other');
      equal(otherEndpoint.requests[0]?.query, 'ASK { ?s ?p ?o }');
    });

    it('should keep the method and the body when redirecting a POST request', async () => {
      const url = await startWithEndpoints();
      const body = new URLSearchParams({ query: 'ASK { ?s ?p ?o }' });

      const redirect = await fetch(`${url}/query/`, { method: 'POST', body, redirect: 'manual' });
      await redirect.text();
      equal(redirect.status, 307);
      equal(redirect.headers.get('location'), '/query');

      const response = await fetch(`${url}/query/`, { method: 'POST', body });
      equal(response.status, 200);
      equal(await response.text(), 'default');
      equal(defaultEndpoint.requests[0]?.query, 'ASK { ?s ?p ?o }');
    });
  });

  describe('rewriting the results', () => {
    it('should keep the characters that the endpoint splits across chunks', async () => {
      // An endpoint that sends a multi-byte character in two separate writes
      const body = Buffer.from('<http://example.org/thing> <http://example.org/name> "Zürich" .\n');
      const cut = body.indexOf(Buffer.from('ü')) + 1;
      const server = createServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/n-triples' });
        res.write(body.subarray(0, cut));
        setTimeout(() => res.end(body.subarray(cut)), 20);
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address() as AddressInfo;

      try {
        const url = await startTrifid({
          endpointUrl: `http://127.0.0.1:${port}/sparql`,
          datasetBaseUrl: 'http://example.org/',
          rewrite: true,
        });

        const response = await query(url, { query: 'CONSTRUCT { ?s ?p ?o } WHERE { ?s ?p ?o }' });

        equal(await response.text(), `<${url}/thing> <${url}/name> "Zürich" .\n`);
      } finally {
        server.close();
      }
    });
  });
});
