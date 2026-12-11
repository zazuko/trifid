import { describe, it } from 'node:test';
import { deepStrictEqual, strictEqual, throws } from 'node:assert';

import { generateClient } from '../lib/sparql/client.ts';
import { initQuery } from '../lib/sparql/query.ts';
import {
  assertRejection,
  createFakeLogger,
  startFakeSparqlEndpoint,
} from '../lib/testing/index.ts';

import type { QueryResult, QueryResultRow } from '../types/index.ts';

/**
 * Read a whole stream as a string. It listens to the events of the stream,
 * since a rewritten response is not async iterable.
 *
 * @param stream The stream to read.
 * @returns The content of the stream.
 */
const readAll = (stream: NodeJS.ReadableStream): Promise<string> =>
  new Promise((resolve, reject) => {
    let content = '';
    stream.on('data', (chunk: Buffer | string) => {
      content += chunk.toString();
    });
    stream.on('end', () => resolve(content));
    stream.on('error', reject);
  });

/**
 * Build the JSON results of a SELECT query.
 *
 * @param bindings The bindings of the results.
 * @returns The JSON results, as a string.
 */
const selectResults = (bindings: Array<Record<string, unknown>>): string =>
  JSON.stringify({
    head: { vars: Object.keys(bindings[0] ?? {}) },
    results: { bindings },
  });

const rewriteResponse = [{ find: 'http://example.org/', replace: 'https://trifid.test/' }];

describe('SPARQL client', () => {
  describe('SELECT queries', () => {
    it('should rewrite the values of the results', async () => {
      await using endpoint = await startFakeSparqlEndpoint(() => ({
        contentType: 'application/sparql-results+json',
        body: selectResults([
          {
            s: { type: 'uri', value: 'http://example.org/a' },
            label: { type: 'literal', value: 'see http://example.org/b' },
            empty: { type: 'literal', value: '' },
          },
        ]),
      }));
      const { query } = generateClient(endpoint.url, {});

      const rows = (await query('SELECT * { ?s ?p ?o }', {
        select: true,
        rewriteResponse,
      })) as QueryResultRow[];

      strictEqual(rows.length, 1);
      strictEqual(rows[0]?.s?.value, 'https://trifid.test/a');
      strictEqual(rows[0]?.s?.termType, 'NamedNode');
      strictEqual(rows[0]?.label?.value, 'see https://trifid.test/b');
      strictEqual(rows[0]?.empty?.value, '');
    });

    it('should rewrite every occurrence in a value', async () => {
      await using endpoint = await startFakeSparqlEndpoint(() => ({
        contentType: 'application/sparql-results+json',
        body: selectResults([
          {
            label: { type: 'literal', value: 'http://example.org/a and http://example.org/b' },
          },
        ]),
      }));
      const { query } = generateClient(endpoint.url, {});

      const rows = (await query('SELECT * { ?s ?p ?o }', {
        select: true,
        rewriteResponse,
      })) as QueryResultRow[];

      strictEqual(rows[0]?.label?.value, 'https://trifid.test/a and https://trifid.test/b');
    });

    it('should apply the replacements in order', async () => {
      await using endpoint = await startFakeSparqlEndpoint(() => ({
        contentType: 'application/sparql-results+json',
        body: selectResults([{ s: { type: 'uri', value: 'http://example.org/a' } }]),
      }));
      const { query } = generateClient(endpoint.url, {});

      const rows = (await query('SELECT * { ?s ?p ?o }', {
        select: true,
        rewriteResponse: [
          { find: 'http://example.org/', replace: 'https://first.test/' },
          { find: 'https://first.test/', replace: 'https://second.test/' },
        ],
      })) as QueryResultRow[];

      strictEqual(rows[0]?.s?.value, 'https://second.test/a');
    });

    it('should keep the values without replacements', async () => {
      await using endpoint = await startFakeSparqlEndpoint(() => ({
        contentType: 'application/sparql-results+json',
        body: selectResults([{ s: { type: 'uri', value: 'http://example.org/a' } }]),
      }));
      const { query } = generateClient(endpoint.url, {});

      const rows = (await query('SELECT * { ?s ?p ?o }', { select: true })) as QueryResultRow[];

      strictEqual(rows[0]?.s?.value, 'http://example.org/a');
    });
  });

  describe('CONSTRUCT queries', () => {
    const triples = '<http://example.org/a> <http://example.org/p> <http://example.org/b> .\n';

    it('should reject when the endpoint answers with an error', async () => {
      await using endpoint = await startFakeSparqlEndpoint(() => ({
        status: 500,
        contentType: 'text/plain',
        body: ' Query evaluation failed \n',
      }));
      const { query } = generateClient(endpoint.url, {});

      await assertRejection(
        query('DESCRIBE <http://example.org/a>', { rewriteResponse }),
        'The SPARQL endpoint answered with 500 Internal Server Error: Query evaluation failed',
      );
    });

    it('should give the status alone when the error has no message', async () => {
      await using endpoint = await startFakeSparqlEndpoint(() => ({ status: 503, body: '' }));
      const { query } = generateClient(endpoint.url, {});

      await assertRejection(
        query('CONSTRUCT {} {}'),
        'The SPARQL endpoint answered with 503 Service Unavailable',
      );
    });

    it('should stream the response with its content type', async () => {
      await using endpoint = await startFakeSparqlEndpoint(() => ({
        contentType: 'text/turtle',
        body: triples,
      }));
      const { query } = generateClient(endpoint.url, {});

      const { response, contentType } = (await query('CONSTRUCT {} {}')) as QueryResult;

      strictEqual(contentType, 'text/turtle');
      strictEqual(await readAll(response), triples);
    });

    it('should rewrite the streamed response', async () => {
      await using endpoint = await startFakeSparqlEndpoint(() => ({
        contentType: 'application/n-triples',
        // Split in the middle of an IRI to replace
        body: [triples.slice(0, 10), triples.slice(10)],
      }));
      const { query } = generateClient(endpoint.url, {});

      const { response } = (await query('CONSTRUCT {} {}', { rewriteResponse })) as QueryResult;

      strictEqual(
        await readAll(response),
        '<https://trifid.test/a> <https://trifid.test/p> <https://trifid.test/b> .\n',
      );
    });

    it('should give an async iterable rewritten response', async () => {
      await using endpoint = await startFakeSparqlEndpoint(() => ({
        contentType: 'application/n-triples',
        body: triples,
      }));
      const { query } = generateClient(endpoint.url, {});

      const { response } = (await query('CONSTRUCT {} {}', { rewriteResponse })) as QueryResult;
      let content = '';
      for await (const chunk of response) {
        content += String(chunk);
      }

      strictEqual(
        content,
        '<https://trifid.test/a> <https://trifid.test/p> <https://trifid.test/b> .\n',
      );
    });

    it('should send the headers of the query', async () => {
      await using endpoint = await startFakeSparqlEndpoint(() => ({
        contentType: 'application/n-triples',
        body: '',
      }));
      const { query } = generateClient(endpoint.url, {});

      const { response } = (await query('CONSTRUCT {} {}', {
        headers: { 'x-test': 'value' },
      })) as QueryResult;
      await readAll(response);

      strictEqual(endpoint.requests[0]?.headers['x-test'], 'value');
    });
  });

  it('should reject an unknown operation of the endpoint', () => {
    throws(
      () => generateClient('http://127.0.0.1:1/query', { operation: 'put' as 'get' }),
      /^TypeError: The `operation` of the endpoint must be one of `get`, `postUrlencoded`, `postDirect`$/,
    );
  });
});

describe('initQuery', () => {
  it('should reject an endpoint without a URL', () => {
    const { logger } = createFakeLogger();

    throws(
      () => initQuery(logger, { other: {} as { url: string } }),
      /^Error: The SPARQL endpoint 'other' has no URL configured$/,
    );
  });

  it('should log the configured endpoints and the queries', async () => {
    await using endpoint = await startFakeSparqlEndpoint(() => ({
      contentType: 'application/sparql-results+json',
      body: JSON.stringify({ head: {}, boolean: true }),
    }));
    const { logger, messages } = createFakeLogger();
    const plugin = createFakeLogger();

    const query = initQuery(logger, { default: { url: endpoint.url } }).query(plugin.logger);

    strictEqual(await query('ASK {}', { ask: true }), true);
    deepStrictEqual(messages.debug, ['Configured following SPARQL endpoint: default']);
    deepStrictEqual(plugin.messages.debug, ['SPARQL query: \nASK {}']);
  });

  it('should reject a query to an unknown endpoint', async () => {
    const { logger } = createFakeLogger();
    const query = initQuery(logger, {
      default: { url: 'http://127.0.0.1:1/query' },
    }).query(logger);

    await assertRejection(query('ASK {}', { endpoint: 'other' }), 'Unknown SPARQL endpoint: other');
  });

  it('should reject a query without endpoints', async () => {
    const { logger } = createFakeLogger();
    const query = initQuery(logger).query(logger);

    await assertRejection(query('ASK {}'), 'Unknown SPARQL endpoint: default');
  });

  it('should use the named endpoint, and reuse its client', async () => {
    await using first = await startFakeSparqlEndpoint(() => ({
      contentType: 'application/sparql-results+json',
      body: JSON.stringify({ head: {}, boolean: true }),
    }));
    await using second = await startFakeSparqlEndpoint(() => ({
      contentType: 'application/sparql-results+json',
      body: JSON.stringify({ head: {}, boolean: false }),
    }));
    const { logger } = createFakeLogger();
    const query = initQuery(logger, {
      default: { url: first.url },
      second: { url: second.url },
    }).query(logger);

    strictEqual(await query('ASK {}', { ask: true }), true);
    strictEqual(await query('ASK {}', { ask: true, endpoint: 'second' }), false);
    strictEqual(await query('ASK {}', { ask: true, endpoint: 'second' }), false);
    strictEqual(first.requests.length, 1);
    strictEqual(second.requests.length, 2);
  });
});
