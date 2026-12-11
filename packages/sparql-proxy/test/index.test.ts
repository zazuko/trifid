import { once } from 'node:events';
import { describe, it, beforeEach, afterEach } from 'node:test';
import { equal, deepEqual, ok, rejects } from 'node:assert';
import rdf from '@zazuko/env-node';
import { createFakeLogger, startFakeSparqlEndpoint, startTestInstance } from 'trifid-core/test';
import sparqlProxy from '../index.ts';

import type { ConfigRecord } from 'trifid-core';
import type { FakeSparqlRequest, TestInstance } from 'trifid-core/test';

describe('sparql-proxy', () => {
  let instance: TestInstance | undefined;
  let defaultTestConfig: ConfigRecord;

  const startTrifid = async (config?: ConfigRecord) => {
    instance = await startTestInstance({
      sparqlProxy: { module: sparqlProxy, config: { ...defaultTestConfig, ...config } },
    });
    return instance.url;
  };

  beforeEach(() => {
    defaultTestConfig = {
      endpointUrl: 'http://example.com/sparql',
      serviceDescriptionWorkerUrl: new URL('./support/workerDouble.js', import.meta.url),
      serviceDescriptionTimeout: 1000,
    };
  });
  afterEach(async () => {
    await instance?.close();
    instance = undefined;
  });

  it('should start in a timely manner', async () => {
    await startTrifid();
  });

  it('should not send the credentials of an instance to the endpoint of another one', async () => {
    await using endpoint = await startFakeSparqlEndpoint();
    const start = (config: ConfigRecord) =>
      startTestInstance({
        sparqlProxy: {
          module: sparqlProxy,
          config: { ...defaultTestConfig, endpointUrl: endpoint.url, ...config },
        },
      });

    await using withCredentials = await start({ username: 'user', password: 'pass' });
    await using withoutCredentials = await start({});
    await withCredentials.fetch('/query?query=ASK%20%7B%7D');
    await withoutCredentials.fetch('/query?query=ASK%20%7B%7D');

    ok(endpoint.requests[0]?.headers.authorization);
    equal(endpoint.requests[1]?.headers.authorization, undefined);
  });

  it('should send the Accept header of the client to the endpoint as it is', async () => {
    await using endpoint = await startFakeSparqlEndpoint();
    await using proxy = await startTestInstance({
      sparqlProxy: {
        module: sparqlProxy,
        config: { ...defaultTestConfig, endpointUrl: endpoint.url },
      },
    });

    const query = encodeURIComponent('CONSTRUCT { ?s ?p ?o } WHERE { ?s ?p ?o }');
    for (const accept of ['application/n-quads', 'application/n-triples, text/turtle;q=0.9']) {
      await proxy.fetch(`/query?query=${query}`, { headers: { accept } });
    }

    deepEqual(
      endpoint.requests.map((request) => request.headers.accept),
      ['application/n-quads', 'application/n-triples, text/turtle;q=0.9'],
    );
  });

  describe('query cancellation', () => {
    /**
     * Wait until the endpoint has received a request.
     *
     * @param requests The requests received by the endpoint.
     * @returns The first request.
     */
    const firstRequest = async (requests: FakeSparqlRequest[]) => {
      while (requests.length === 0) {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      return requests[0] as FakeSparqlRequest;
    };

    it('should abort the query when the client goes away before the endpoint answers', async () => {
      await using endpoint = await startFakeSparqlEndpoint(async (request) => {
        await once(request.signal, 'abort');
        return {};
      });
      const { logger, messages } = createFakeLogger();
      await using proxy = await startTestInstance({
        sparqlProxy: {
          module: async (trifid) => sparqlProxy({ ...trifid, logger }),
          config: { ...defaultTestConfig, endpointUrl: endpoint.url },
        },
      });

      const controller = new AbortController();
      const response = proxy.fetch('/query?query=ASK%20%7B%7D', { signal: controller.signal });
      const request = await firstRequest(endpoint.requests);
      controller.abort();

      await rejects(response, { name: 'AbortError' });
      if (!request.signal.aborted) {
        await once(request.signal, 'abort');
      }
      deepEqual(messages.error, []);
    });

    it('should stop streaming the results when the client goes away', async () => {
      await using endpoint = await startFakeSparqlEndpoint(() => ({
        contentType: 'application/n-triples',
        body: Array.from(
          { length: 1000 },
          () => '<http://example.com/s> <http://example.com/p> "o" .\n',
        ),
      }));
      await using proxy = await startTestInstance({
        sparqlProxy: {
          module: sparqlProxy,
          config: { ...defaultTestConfig, endpointUrl: endpoint.url },
        },
      });

      const controller = new AbortController();
      const response = await fetch(`${proxy.url}/query?query=CONSTRUCT%20%7B%7D%20WHERE%20%7B%7D`, {
        // Without compression, which would hold back the first results
        headers: { 'accept-encoding': 'identity' },
        signal: controller.signal,
      });
      const reader = response.body!.getReader();
      await reader.read();
      controller.abort();

      const request = await firstRequest(endpoint.requests);
      if (!request.signal.aborted) {
        await once(request.signal, 'abort');
      }
    });
  });

  describe('requesting service description', () => {
    const forwardedProperties = rdf.termMap([[rdf.ns.sd.feature, undefined]]);

    it('does not serve Service Description when there are any query string', async () => {
      // given: a local endpoint, which the request is proxied to
      await using endpoint = await startFakeSparqlEndpoint(() => ({ body: 'proxied' }));
      await startTrifid({ endpointUrl: endpoint.url, serviceDescriptionTimeout: 0 });

      // when
      const response = await instance!.fetch('/query?foo=bar');

      // then
      equal(response.headers.get('content-type'), 'text/plain');
      equal(response.body, 'proxied');
    });

    for (const [property] of forwardedProperties) {
      if (rdf.ns.sd.endpoint.equals(property)) continue;

      it(`should forward standard property ${property.value}`, async () => {
        // given
        const url = await startTrifid();

        // when
        const response = await rdf.fetch(`${url}/query`);
        const dataset = await response.dataset();

        // then
        const service = rdf.clownface({ dataset }).has(rdf.ns.sd.endpoint);
        ok(service.out(property).values.length > 0);
      });
    }

    it('replaces endpoint URL', async () => {
      // given
      const url = await startTrifid();

      // when
      for (const path of ['query', 'query/']) {
        const response = await rdf.fetch(`${url}/${path}`);
        const dataset = await response.dataset();

        // then
        const service = rdf.clownface({ dataset }).has(rdf.ns.sd.endpoint);
        deepEqual(service.out(rdf.ns.sd.endpoint).term, rdf.namedNode(`${url}/${path}`));
      }
    });

    it('serves minimal description if original service is too slow', async () => {
      // given
      const url = await startTrifid({
        serviceDescriptionTimeout: 0,
      });

      // when
      const response = await rdf.fetch(`${url}/query`);
      const dataset = await response.dataset();

      // then
      const service = rdf.clownface({ dataset }).has(rdf.ns.sd.endpoint);
      deepEqual(service.out(rdf.ns.sd.endpoint).term, rdf.namedNode(`${url}/query`));
    });

    it('serves minimal description if original service fails', async () => {
      // given
      const url = await startTrifid({
        serviceDescriptionWorkerUrl: new URL('./support/failingWorker.js', import.meta.url),
      });

      // when
      const response = await rdf.fetch(`${url}/query`);
      const dataset = await response.dataset();

      // then
      const service = rdf.clownface({ dataset }).has(rdf.ns.sd.endpoint);
      deepEqual(service.out(rdf.ns.sd.endpoint).term, rdf.namedNode(`${url}/query`));
    });

    for (const property of [rdf.namedNode('http://example.org/foo')]) {
      it(`removes non-standard property ${property.value}`, async () => {
        // given
        const url = await startTrifid();

        // when
        const response = await rdf.fetch(`${url}/query`);
        const dataset = await response.dataset();

        // then
        const service = rdf.clownface({ dataset }).has(rdf.ns.sd.endpoint);
        equal(service.out(property).terms.length, 0);
      });
    }

    it('copies deep subtrees', async () => {
      // given
      const url = await startTrifid();

      // when
      const response = await rdf.fetch(`${url}/query`);
      const dataset = await response.dataset();

      // then
      const service = rdf.clownface({ dataset }).has(rdf.ns.sd.endpoint);
      const actual = service
        .out(rdf.ns.sd.defaultDataset)
        .out(rdf.ns.sd.namedGraph)
        .out(rdf.ns.sd.graph)
        .out(rdf.ns._void.triples);
      deepEqual(actual.term, rdf.literal('2000', rdf.ns.xsd.integer));
    });

    it('respects content negotiation', async () => {
      // given
      await startTrifid();

      // when
      const response = await instance!.fetch('/query', { headers: { accept: 'text/turtle' } });

      // then
      equal(response.headers.get('content-type'), 'text/turtle');
    });
  });
});
