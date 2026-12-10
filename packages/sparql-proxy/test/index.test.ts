import { describe, it, beforeEach, afterEach } from 'node:test';
import { equal, deepEqual, ok } from 'node:assert';
import rdf from '@zazuko/env-node';
import { startFakeSparqlEndpoint, startTestInstance } from 'trifid-core/test';
import sparqlProxy from '../index.ts';

import type { ConfigRecord } from 'trifid-core';
import type { TestInstance } from 'trifid-core/test';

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
