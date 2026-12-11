import { deepStrictEqual, strictEqual } from 'node:assert';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createFakeLogger, startFakeSparqlEndpoint, startTestInstance } from 'trifid-core/test';
import fetchHandler from 'trifid-handler-fetch';

import entityRendererTrifidPlugin from '../index.ts';

import type { ConfigRecord } from 'trifid-core';
import type { FakeSparqlRequest, FakeSparqlResponse } from 'trifid-core/test';

const dataPath = fileURLToPath(new URL('./support/graphs.trig', import.meta.url));

const html = { accept: 'text/html' };

/**
 * Get the rows of the table of the named graphs.
 *
 * @param body The HTML of the page.
 * @returns The graphs and their numbers of triples, or `undefined` without a table.
 */
const namedGraphRows = (body: string): Array<[string, string]> | undefined => {
  const table = body.match(/<table class="metadata-table">([\s\S]*?)<\/table>/)?.[1];
  if (table === undefined) {
    return undefined;
  }
  return [...table.matchAll(/<td><a href="([^"]*)">[^<]*<\/a><\/td>\s*<td>(\d+)<\/td>/g)].map(
    (match) => [match[1] as string, match[2] as string],
  );
};

describe('@zazuko/trifid-entity-renderer named graphs', () => {
  it('should show the named graphs of the resource, even when DESCRIBE does not give them', async () => {
    // Oxigraph answers a DESCRIBE with all the triples in the default graph
    await using instance = await startTestInstance(
      {
        endpoint: {
          module: fetchHandler,
          paths: ['/query'],
          methods: ['GET', 'POST'],
          config: { url: dataPath, contentType: 'application/trig' },
        },
        entityRenderer: { module: entityRendererTrifidPlugin },
      },
      { config: { globals: { endpoints: { default: { url: '/query' } } } } },
    );

    const res = await instance.fetch('/amy', { host: 'example.org', headers: html });

    strictEqual(res.status, 200);
    // All the triples are shown…
    for (const value of ['Amy, in the default graph', 'Amy', '42']) {
      strictEqual(res.body.includes(value), true, value);
    }
    // …and the table tells which named graphs they come from
    deepStrictEqual(namedGraphRows(res.body), [
      ['http://example.org/people', '2'],
      ['http://example.org/ages', '1'],
    ]);
    strictEqual(res.body.includes('Default graph'), false);
  });
});

/**
 * Start an instance whose endpoint is a fake one.
 *
 * @param answer Answer the SELECT queries.
 * @param config Additional configuration of the entity renderer.
 * @returns The instance, the endpoint and the messages logged by the renderer.
 */
const startWithFakeEndpoint = async (
  answer: (request: FakeSparqlRequest) => FakeSparqlResponse,
  config: ConfigRecord = {},
) => {
  const endpoint = await startFakeSparqlEndpoint((request) => {
    if (request.query.startsWith('ASK')) {
      return {
        contentType: 'application/sparql-results+json',
        body: JSON.stringify({ head: {}, boolean: true }),
      };
    }
    if (request.query.startsWith('DESCRIBE')) {
      // An endpoint that only answers with Turtle
      return {
        contentType: 'text/turtle',
        body: '<http://example.org/amy> <http://schema.org/name> "Amy" .',
      };
    }
    return answer(request);
  });
  const { logger, messages } = createFakeLogger();
  const instance = await startTestInstance(
    {
      entityRenderer: {
        module: async (trifid) => entityRendererTrifidPlugin({ ...trifid, logger }),
        config,
      },
    },
    { config: { globals: { endpoints: { default: { url: endpoint.url } } } } },
  );
  return { endpoint, instance, messages };
};

const graphResults = (rows: Array<[string, number]>): FakeSparqlResponse => ({
  contentType: 'application/sparql-results+json',
  body: JSON.stringify({
    head: { vars: ['graph', 'count'] },
    results: {
      bindings: rows.map(([graph, count]) => ({
        graph: { type: 'uri', value: graph },
        count: {
          type: 'literal',
          value: String(count),
          datatype: 'http://www.w3.org/2001/XMLSchema#integer',
        },
      })),
    },
  }),
});

describe('@zazuko/trifid-entity-renderer named graphs query', () => {
  it('should ask for N-Triples or Turtle, and render a Turtle answer', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint(() =>
      graphResults([['http://example.org/people', 1]]),
    );
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy', { host: 'example.org', headers: html });

    strictEqual(res.status, 200);
    strictEqual(res.body.includes('Amy'), true);
    const describe = endpoint.requests.find((request) => request.query.startsWith('DESCRIBE'));
    strictEqual(describe?.headers.accept, 'application/n-triples, text/turtle;q=0.9');
    deepStrictEqual(namedGraphRows(res.body), [['http://example.org/people', '1']]);
  });

  it('should use the configured query', async () => {
    const namedGraphsQuery =
      'SELECT ?graph (COUNT(*) AS ?count) WHERE { GRAPH ?graph { ?s ?p <{{iri}}> } } GROUP BY ?graph';
    const { endpoint, instance } = await startWithFakeEndpoint(
      () => graphResults([['http://example.org/links', 3]]),
      { namedGraphsQuery },
    );
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy', { host: 'example.org', headers: html });

    deepStrictEqual(namedGraphRows(res.body), [['http://example.org/links', '3']]);
    strictEqual(
      endpoint.requests.some(
        (request) =>
          request.query === namedGraphsQuery.replace('{{iri}}', 'http://example.org/amy'),
      ),
      true,
    );
  });

  it('should not show a table when the resource is in no named graph', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint(() => graphResults([]));
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy', { host: 'example.org', headers: html });

    strictEqual(res.status, 200);
    strictEqual(namedGraphRows(res.body), undefined);
  });

  it('should not query the named graphs when they are not shown', async () => {
    for (const [config, path] of [
      [{ showNamedGraphs: false }, '/amy'],
      [{}, '/amy?showNamedGraphs=false'],
    ] as const) {
      const { endpoint, instance } = await startWithFakeEndpoint(
        () => graphResults([['http://example.org/people', 1]]),
        config,
      );
      await using _endpoint = endpoint;
      await using _instance = instance;

      const res = await instance.fetch(path, { host: 'example.org', headers: html });

      strictEqual(res.status, 200, path);
      strictEqual(namedGraphRows(res.body), undefined, path);
      strictEqual(
        endpoint.requests.some((request) => request.query.includes('GRAPH ?graph')),
        false,
        path,
      );
    }
  });

  it('should show the page without the table when the query fails', async () => {
    const { endpoint, instance, messages } = await startWithFakeEndpoint(() => ({
      status: 400,
      contentType: 'text/plain',
      body: 'GRAPH is not supported',
    }));
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy', { host: 'example.org', headers: html });

    strictEqual(res.status, 200);
    strictEqual(res.body.includes('Amy'), true);
    strictEqual(namedGraphRows(res.body), undefined);
    strictEqual(
      messages.warn.some((message) =>
        String(message).startsWith('Could not load the named graphs of <http://example.org/amy>'),
      ),
      true,
    );
  });
});
