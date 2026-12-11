import { deepEqual, equal, ok, rejects } from 'node:assert';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { describe, it } from 'node:test';

import rdf from '@zazuko/env-node';
import { createFakeLogger, startFakeSparqlEndpoint, startTestInstance } from 'trifid-core/test';

import sparqlProxy from '../index.ts';
import fsd from '../lib/fetchServiceDescription.ts';

import type { AddressInfo } from 'node:net';
import type { ConfigRecord, TrifidPlugin } from 'trifid-core';
import type { TestPluginEntry } from 'trifid-core/test';

import type { Dataset } from '../lib/serviceDescription.ts';

const workerDouble = new URL('./support/workerDouble.js', import.meta.url);

/**
 * Start an instance with the proxy.
 *
 * @param config The configuration of the proxy.
 * @param entry Other fields of the plugin entry, such as the methods or the module.
 * @returns The instance and the messages logged by the proxy.
 */
const startProxy = async (config: ConfigRecord, entry: Partial<TestPluginEntry> = {}) => {
  const { logger, messages } = createFakeLogger();
  const module: TrifidPlugin = async (trifid) => sparqlProxy({ ...trifid, logger });
  const instance = await startTestInstance({
    sparqlProxy: {
      module,
      config: { serviceDescriptionWorkerUrl: workerDouble, ...config },
      ...entry,
    },
  });
  return { instance, messages };
};

/**
 * Wait until a condition is true.
 *
 * @param condition The condition.
 */
const waitFor = async (condition: () => boolean) => {
  while (!condition()) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

/**
 * Parse an RDF document.
 *
 * @param body The document.
 * @param contentType Its media type.
 * @returns The dataset.
 */
const parse = (body: string, contentType: string) =>
  rdf.dataset().import(rdf.formats.parsers.import(contentType, Readable.from([body])) as never);

const serviceDescription = (endpointUrl: string) => `
  @prefix sd: <http://www.w3.org/ns/sparql-service-description#> .
  [] a sd:Service ;
    sd:endpoint <${endpointUrl}> ;
    sd:feature sd:DereferencesURIs ;
    <http://example.org/nonStandard> "removed" .
`;

describe('fetchServiceDescription', () => {
  it('should fetch and parse the service description, with the configured headers and format', async () => {
    await using endpoint = await startFakeSparqlEndpoint(() => ({
      contentType: 'text/turtle',
      body: serviceDescription('http://example.org/sparql'),
    }));

    // The return type of `response.dataset()` is lost in the types of `@zazuko/env-node`
    const dataset: Dataset = await fsd.fetchServiceDescription(endpoint.url, {
      headers: { authorization: 'Basic dXNlcjpwYXNz' },
      format: 'text/turtle',
    });

    equal(endpoint.requests[0]?.method, 'GET');
    equal(endpoint.requests[0]?.headers.accept, 'text/turtle');
    equal(endpoint.requests[0]?.headers.authorization, 'Basic dXNlcjpwYXNz');
    equal(dataset.match(null, rdf.ns.sd.feature, rdf.ns.sd.DereferencesURIs).size, 1);
  });

  it('should accept any format by default', async () => {
    await using endpoint = await startFakeSparqlEndpoint(() => ({
      contentType: 'text/turtle',
      body: serviceDescription('http://example.org/sparql'),
    }));

    await fsd.fetchServiceDescription(endpoint.url, {});

    equal(endpoint.requests[0]?.headers.accept, '*/*');
  });
});

describe('service description worker', () => {
  it('should refuse to run outside of a worker thread', async () => {
    await rejects(import('../lib/serviceDescriptionWorker.ts'), {
      message: 'This module must be run as a worker thread',
    });
  });

  it('should serve the standard properties of the service description of the endpoint', async () => {
    await using endpoint = await startFakeSparqlEndpoint();
    endpoint.respond(() => ({
      contentType: 'text/turtle',
      body: serviceDescription(endpoint.url),
    }));
    const { instance } = await startProxy({
      endpointUrl: endpoint.url,
      headers: { 'x-api-key': 'secret' },
      // The real worker, which fetches the service description of the endpoint
      serviceDescriptionWorkerUrl: new URL('../lib/serviceDescriptionWorker.ts', import.meta.url),
      serviceDescriptionFormat: 'text/turtle',
    });
    await using _instance = instance;

    const response = await instance.fetch('/query', {
      headers: { accept: 'application/n-triples' },
    });

    equal(response.status, 200);
    const dataset = await parse(response.body, 'application/n-triples');
    const service = rdf.clownface({ dataset }).has(rdf.ns.rdf.type, rdf.ns.sd.Service);
    equal(service.terms.length, 1);
    deepEqual(service.out(rdf.ns.sd.feature).values, [rdf.ns.sd.DereferencesURIs.value]);
    // The endpoint is the proxy, and the other properties are left out
    deepEqual(service.out(rdf.ns.sd.endpoint).values, [`${instance.url}/query`]);
    equal(service.out(rdf.namedNode('http://example.org/nonStandard')).terms.length, 0);
    equal(endpoint.requests[0]?.headers['x-api-key'], 'secret');
    equal(endpoint.requests[0]?.headers.accept, 'text/turtle');
  });

  it('should serve a minimal service description when the worker crashes', async () => {
    const { instance, messages } = await startProxy({
      endpointUrl: 'http://example.org/sparql',
      serviceDescriptionWorkerUrl: new URL('./support/crashingWorker.js', import.meta.url),
    });
    await using _instance = instance;

    const response = await instance.fetch('/query', { headers: { accept: 'text/turtle' } });

    equal(response.status, 200);
    const dataset = await parse(response.body, 'text/turtle');
    equal(dataset.match(null, rdf.ns.rdf.type, rdf.ns.sd.Service).size, 1);
    deepEqual(messages.error, [
      'Service description worker error: The service description worker crashed',
    ]);
  });

  it('should answer with a 406 when no format of the service description is acceptable', async () => {
    const { instance } = await startProxy({ endpointUrl: 'http://example.org/sparql' });
    await using _instance = instance;

    const response = await instance.fetch('/query', { headers: { accept: 'image/png' } });

    equal(response.status, 406);
  });
});

describe('sparql-proxy queries', () => {
  const query = encodeURIComponent('SELECT * WHERE { ?s ?p ?o }');

  it('should send the accept header of the configured format', async () => {
    await using endpoint = await startFakeSparqlEndpoint();
    const { instance } = await startProxy({
      endpointUrl: endpoint.url,
      formats: { csv: 'text/csv' },
    });
    await using _instance = instance;

    await instance.fetch(`/query?query=${query}&format=csv`, {
      headers: { accept: 'application/sparql-results+xml' },
    });
    // An unknown format keeps the accept header of the client
    await instance.fetch(`/query?query=${query}&format=tsv`, {
      headers: { accept: 'application/sparql-results+xml' },
    });
    // An inherited property is not a configured format
    await instance.fetch(`/query?query=${query}&format=constructor`, {
      headers: { accept: 'application/sparql-results+xml' },
    });
    // The first value of a repeated format is used
    await instance.fetch(`/query?query=${query}&format=csv&format=tsv`, {
      headers: { accept: 'application/sparql-results+xml' },
    });
    // Without an accept header, the results are asked for as JSON
    await instance.fetch(`/query?query=${query}`, { host: 'localhost' });

    deepEqual(
      endpoint.requests.map((request) => request.headers.accept),
      [
        'text/csv',
        'application/sparql-results+xml',
        'application/sparql-results+xml',
        'text/csv',
        'application/sparql-results+json',
      ],
    );
  });

  it('should pass on the media types of SPARQL results and RDF, with their charset', async () => {
    const types = [
      'application/sparql-results+json; charset=utf-8',
      'application/sparql-results+xml',
      'text/turtle;charset=UTF-8',
      'application/n-triples',
      'text/plain; charset=utf-8',
    ];
    // The requests are sent one after the other, so each gets the next type
    let index = 0;
    await using endpoint = await startFakeSparqlEndpoint(() => ({
      contentType: types[index++],
      body: 'results',
    }));
    const { instance } = await startProxy({ endpointUrl: endpoint.url });
    await using _instance = instance;

    const expected = [
      'application/sparql-results+json; charset=utf-8',
      'application/sparql-results+xml',
      'text/turtle; charset=UTF-8',
      'application/n-triples',
      'text/plain; charset=utf-8',
    ];
    for (const type of expected) {
      const response = await instance.fetch(`/query?query=${query}`);
      equal(response.headers.get('content-type'), type);
      equal(response.headers.get('x-content-type-options'), 'nosniff');
      equal(response.body, 'results');
    }
  });

  it('should send other responses of the endpoint as plain text', async () => {
    await using endpoint = await startFakeSparqlEndpoint(() => ({
      status: 400,
      contentType: 'text/html; charset=utf-8',
      body: '<script>alert(1)</script>',
    }));
    const { instance } = await startProxy({ endpointUrl: endpoint.url });
    await using _instance = instance;

    const response = await instance.fetch(`/query?query=${query}`);

    equal(response.status, 400);
    equal(response.headers.get('content-type'), 'text/plain; charset=utf-8');
    equal(response.headers.get('x-content-type-options'), 'nosniff');
    equal(response.body, '<script>alert(1)</script>');
  });

  it('should refuse the methods it cannot read a query from', async () => {
    await using endpoint = await startFakeSparqlEndpoint();
    const { instance } = await startProxy(
      { endpointUrl: endpoint.url },
      { paths: ['/query'], methods: ['GET', 'POST', 'PUT'] },
    );
    await using _instance = instance;

    const response = await instance.fetch(`/query?query=${query}`, { method: 'PUT' });

    equal(response.status, 405);
    equal(response.body, 'Method Not Allowed');
    equal(endpoint.requests.length, 0);
  });

  it('should answer with a 500 when the endpoint cannot be reached', async () => {
    const endpoint = await startFakeSparqlEndpoint();
    await endpoint.close();
    const { instance, messages } = await startProxy({ endpointUrl: endpoint.url });
    await using _instance = instance;

    const response = await instance.fetch(`/query?query=${query}`);

    equal(response.status, 500);
    equal(response.body, 'Error while querying the endpoint');
    equal(messages.error[0], 'Error while querying the endpoint');
    equal(messages.error.length, 2);
  });

  it('should rewrite the query but not the results when `rewriteResults` is false', async () => {
    await using endpoint = await startFakeSparqlEndpoint(() => ({
      contentType: 'application/n-triples',
      body: '<http://data.example/a> <http://data.example/p> "o" .\n',
    }));
    const { instance } = await startProxy({
      endpointUrl: endpoint.url,
      datasetBaseUrl: 'http://data.example/',
      rewrite: true,
      rewriteResults: false,
    });
    await using _instance = instance;

    const sparqlQuery = `DESCRIBE <${instance.url}/a>`;
    const response = await instance.fetch(`/query?query=${encodeURIComponent(sparqlQuery)}`);

    equal(endpoint.requests[0]?.query, 'DESCRIBE <http://data.example/a>');
    equal(response.body, '<http://data.example/a> <http://data.example/p> "o" .\n');
  });

  it('should send the query as it is when `rewriteQuery` is false', async () => {
    await using endpoint = await startFakeSparqlEndpoint(() => ({
      contentType: 'application/n-triples',
      body: '<http://data.example/a> <http://data.example/p> "o" .\n',
    }));
    const { instance } = await startProxy({
      endpointUrl: endpoint.url,
      datasetBaseUrl: 'http://data.example/',
      rewrite: true,
      rewriteQuery: false,
    });
    await using _instance = instance;

    const sparqlQuery = `DESCRIBE <${instance.url}/a>`;
    const response = await instance.fetch(`/query?query=${encodeURIComponent(sparqlQuery)}`);

    equal(endpoint.requests[0]?.query, sparqlQuery);
    equal(response.body, `<${instance.url}/a> <${instance.url}/p> "o" .\n`);
  });

  it('should log a warning when the results fail while being rewritten', async () => {
    // An endpoint that closes the connection in the middle of the results
    const server = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/n-triples' });
      response.write('<http://data.example/a> <http://data.example/p> "o" .\n', () => {
        setTimeout(() => response.destroy(), 20);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    await using _server = {
      [Symbol.asyncDispose]: () =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => resolve());
        }),
    };
    const { port } = server.address() as AddressInfo;
    const { instance, messages } = await startProxy({
      endpointUrl: `http://127.0.0.1:${port}/query`,
      datasetBaseUrl: 'http://data.example/',
      rewrite: true,
    });
    await using _instance = instance;

    await instance.fetch(`/query?query=${query}`).catch(() => undefined);
    await waitFor(() => messages.warn.length > 0);

    ok(messages.warn[0]?.startsWith('Error while rewriting the results: '), messages.warn[0]);
  });

  it('should add the query to the OpenTelemetry span of the request', async () => {
    await using endpoint = await startFakeSparqlEndpoint();
    const attributes: Record<string, unknown> = {};
    const events: Array<{ name: string; attributes?: Record<string, unknown> }> = [];
    const span = {
      setAttribute: (key: string, value: unknown) => {
        attributes[key] = value;
      },
      addEvent: (name: string, eventAttributes?: Record<string, unknown>) => {
        events.push({ name, attributes: eventAttributes });
      },
    };
    const { instance } = await startProxy(
      { endpointUrl: endpoint.url },
      {
        // Decorate the requests as the OpenTelemetry instrumentation of Fastify does
        module: async (trifid) => {
          trifid.server.decorateRequest('opentelemetry', () => ({ span }));
          return sparqlProxy(trifid);
        },
      },
    );
    await using _instance = instance;

    const response = await instance.fetch(`/query?query=${query}`);

    equal(response.status, 200);
    deepEqual(attributes, { 'db.system': 'sparql' });
    deepEqual(events, [
      { name: 'sparql.query', attributes: { statement: 'SELECT * WHERE { ?s ?p ?o }' } },
    ]);
  });
});
