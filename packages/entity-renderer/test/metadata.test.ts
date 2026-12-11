import { deepStrictEqual, rejects, strictEqual } from 'node:assert';
import { describe, it } from 'node:test';

import rdf from '@zazuko/env';
import { createFakeLogger } from 'trifid-core/test';

import { createMetadataProvider } from '../renderer/metadata.ts';
import { loadNamedGraphs } from '../renderer/metadata/namedGraphs.ts';

import type { QueryResultRow, TrifidQuery, TrifidQueryOptions } from 'trifid-core';

/**
 * Create a query function that answers every query with the same rows, and
 * records the queries it receives.
 *
 * @param rows The rows to answer with.
 * @returns The query function and the received queries.
 */
const createQuery = (rows: QueryResultRow[] = []) => {
  const calls: Array<{ query: string; options?: TrifidQueryOptions }> = [];
  const query = (async (query: string, options?: TrifidQueryOptions) => {
    calls.push({ query, options });
    return rows;
  }) as TrifidQuery;
  return { query, calls };
};

/**
 * Create a row of the named graphs query.
 *
 * @param graph The graph.
 * @param count The number of triples, as a string.
 * @returns The row.
 */
const row = (graph: QueryResultRow[string], count?: string): QueryResultRow => ({
  graph,
  ...(count === undefined ? {} : { count: rdf.literal(count, rdf.ns.xsd.integer) }),
});

const request = (query: Record<string, string> = {}) => ({ query });

const people = rdf.namedNode('http://example.org/people');

describe('loadNamedGraphs', () => {
  it('should put the IRI in the query, and pass the options on', async () => {
    const { query, calls } = createQuery();
    const signal = new AbortController().signal;
    const rewriteResponse = [{ find: 'http://example.org/', replace: 'http://localhost/' }];

    await loadNamedGraphs({
      query,
      namedGraphsQuery: 'SELECT * { GRAPH ?graph { <{{iri}}> ?p <{{iri}}> } }',
      iri: 'http://example.org/amy',
      rewriteResponse,
      headers: { cookie: 'i18n=en' },
      signal,
    });

    strictEqual(
      calls[0]?.query,
      'SELECT * { GRAPH ?graph { <http://example.org/amy> ?p <http://example.org/amy> } }',
    );
    deepStrictEqual(calls[0]?.options, {
      select: true,
      rewriteResponse,
      headers: { cookie: 'i18n=en' },
      signal,
    });
  });

  it('should shorten the IRIs of the graphs with the known prefixes', async () => {
    const { query } = createQuery([
      row(rdf.namedNode('http://schema.org/'), '3'),
      row(people, '2'),
    ]);

    deepStrictEqual(
      await loadNamedGraphs({ query, namedGraphsQuery: '', iri: 'http://example.org/amy' }),
      [
        {
          namedGraph: 'http://schema.org/',
          namedGraphLabel: 'schema:',
          namedGraphLink: 'http://schema.org/',
          quadsCount: 3,
        },
        {
          namedGraph: 'http://example.org/people',
          namedGraphLabel: 'http://example.org/people',
          namedGraphLink: 'http://example.org/people',
          quadsCount: 2,
        },
      ],
    );
  });

  it('should only give a link for the graphs with a safe scheme', async () => {
    const { query } = createQuery([
      row(rdf.namedNode('javascript:alert(1)'), '1'),
      row(rdf.namedNode('JavaScript:alert(2)'), '2'),
      row(rdf.namedNode('mailto:amy@example.org'), '3'),
      row(rdf.namedNode('https://example.org/people'), '4'),
    ]);

    deepStrictEqual(
      await loadNamedGraphs({ query, namedGraphsQuery: '', iri: 'http://example.org/amy' }),
      [
        {
          namedGraph: 'javascript:alert(1)',
          namedGraphLabel: 'javascript:alert(1)',
          quadsCount: 1,
        },
        {
          namedGraph: 'JavaScript:alert(2)',
          namedGraphLabel: 'JavaScript:alert(2)',
          quadsCount: 2,
        },
        {
          namedGraph: 'mailto:amy@example.org',
          namedGraphLabel: 'mailto:amy@example.org',
          namedGraphLink: 'mailto:amy@example.org',
          quadsCount: 3,
        },
        {
          namedGraph: 'https://example.org/people',
          namedGraphLabel: 'https://example.org/people',
          namedGraphLink: 'https://example.org/people',
          quadsCount: 4,
        },
      ],
    );
  });

  it('should leave out the rows without a named graph or a number of triples', async () => {
    const { query } = createQuery([
      row(rdf.blankNode('b0'), '1'),
      row(rdf.literal('http://example.org/literal'), '1'),
      row(undefined as unknown as QueryResultRow[string], '1'),
      row(rdf.namedNode('http://example.org/no-count')),
      row(rdf.namedNode('http://example.org/not-a-number'), 'many'),
      row(rdf.namedNode('http://example.org/too-large'), `1${'0'.repeat(20)}`),
      row(people, '7'),
    ]);

    deepStrictEqual(
      await loadNamedGraphs({ query, namedGraphsQuery: '', iri: 'http://example.org/amy' }),
      [
        {
          namedGraph: 'http://example.org/people',
          namedGraphLabel: 'http://example.org/people',
          namedGraphLink: 'http://example.org/people',
          quadsCount: 7,
        },
      ],
    );
  });
});

describe('createMetadataProvider', () => {
  const namedGraphsQuery = 'SELECT ?graph ?count { <{{iri}}> ?p ?o }';
  const context = { iri: 'http://example.org/amy', isContainer: false };
  const expected = [
    {
      namedGraph: 'http://example.org/people',
      namedGraphLabel: 'http://example.org/people',
      namedGraphLink: 'http://example.org/people',
      quadsCount: 2,
    },
  ];

  it('should give the named graphs of the resource by default', async () => {
    const { query, calls } = createQuery([row(people, '2')]);
    const provider = createMetadataProvider({ options: { namedGraphsQuery }, query });

    deepStrictEqual(await provider(request(), context), { namedGraphs: expected });
    strictEqual(calls[0]?.query, 'SELECT ?graph ?count { <http://example.org/amy> ?p ?o }');
  });

  it('should let the request show the named graphs that are hidden by the configuration', async () => {
    const { query } = createQuery([row(people, '2')]);
    const provider = createMetadataProvider({
      options: { namedGraphsQuery, showNamedGraphs: false },
      query,
    });

    deepStrictEqual(await provider(request(), context), {});
    deepStrictEqual(await provider(request({ showNamedGraphs: 'true' }), context), {
      namedGraphs: expected,
    });
  });

  it('should hide the named graphs with an invalid query parameter', async () => {
    const { query, calls } = createQuery([row(people, '2')]);
    const provider = createMetadataProvider({ options: { namedGraphsQuery }, query });

    deepStrictEqual(await provider(request({ showNamedGraphs: 'yes' }), context), {});
    strictEqual(calls.length, 0);
  });

  it('should not query the named graphs of a container', async () => {
    const { query, calls } = createQuery([row(people, '2')]);
    const provider = createMetadataProvider({ options: { namedGraphsQuery }, query });

    deepStrictEqual(await provider(request(), { ...context, isContainer: true }), {});
    strictEqual(calls.length, 0);
  });

  it('should log a warning and give no named graphs when the query fails', async () => {
    const { logger, messages } = createFakeLogger();
    const query = (async () => {
      throw new Error('GRAPH is not supported');
    }) as unknown as TrifidQuery;
    const provider = createMetadataProvider({ options: { namedGraphsQuery }, query, logger });

    deepStrictEqual(await provider(request(), context), {});
    deepStrictEqual(messages.warn, [
      'Could not load the named graphs of <http://example.org/amy>: GRAPH is not supported',
    ]);
  });

  it('should fail when the query was aborted', async () => {
    const { logger, messages } = createFakeLogger();
    const controller = new AbortController();
    const query = (async () => {
      controller.abort();
      throw new Error('This operation was aborted');
    }) as unknown as TrifidQuery;
    const provider = createMetadataProvider({ options: { namedGraphsQuery }, query, logger });

    await rejects(provider(request(), { ...context, signal: controller.signal }), {
      message: 'This operation was aborted',
    });
    deepStrictEqual(messages.warn, []);
  });
});
