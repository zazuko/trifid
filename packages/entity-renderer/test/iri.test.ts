import { deepStrictEqual, ok, strictEqual } from 'node:assert';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';

import { startFakeSparqlEndpoint, startTestInstance } from 'trifid-core/test';
import type { FakeSparqlEndpoint, TestInstance } from 'trifid-core/test';

import entityRendererTrifidPlugin from '../index.ts';
import { isSafeIri } from '../lib/iri.ts';

describe('isSafeIri', () => {
  it('should accept usual IRIs', () => {
    ok(isSafeIri('http://example.org/'));
    ok(isSafeIri("http://example.org/person/o'brien?a=1&b=(2)#section"));
    ok(isSafeIri('http://example.org/caf%C3%A9'));
    ok(isSafeIri('http://example.org/café'));
  });

  it('should reject the characters that could change a query', () => {
    for (const character of ['<', '>', '"', '{', '}', '|', '^', '`', '\\', ' ', '\n', '\t', '\0']) {
      strictEqual(isSafeIri(`http://example.org/a${character}b`), false, JSON.stringify(character));
    }
  });
});

describe('@zazuko/trifid-entity-renderer with unsafe IRIs', () => {
  // A local SPARQL endpoint that records the queries, and answers `false` to every ASK query
  let endpoint: FakeSparqlEndpoint;
  let instance: TestInstance;
  const answerFalse = () => ({
    contentType: 'application/sparql-results+json',
    body: JSON.stringify({ head: {}, boolean: false }),
  });

  before(async () => {
    endpoint = await startFakeSparqlEndpoint(answerFalse);
  });

  after(async () => {
    await endpoint.close();
  });

  beforeEach(async () => {
    endpoint.reset();
    instance = await startTestInstance(
      { entityRenderer: { module: entityRendererTrifidPlugin } },
      { config: { globals: { endpoints: { default: { url: endpoint.url } } } } },
    );
  });

  afterEach(async () => {
    await instance.close();
  });

  it('should query the endpoint for a usual IRI', async () => {
    const res = await instance.fetch('/person/amy', { host: 'example.org' });
    strictEqual(res.status, 404);
    deepStrictEqual(
      endpoint.requests.map(({ query }) => query),
      ['ASK { <http://example.org/person/amy> ?p ?o }'],
    );
  });

  it('should not put a forged Host header in a query', async () => {
    const res = await instance.fetch('/', { host: 'x")filter(true)filter(str($s)!="' });
    strictEqual(res.status, 404);
    // The forged host is not used: the IRI is built from the address the request came in on
    const { port } = new URL(instance.url);
    deepStrictEqual(
      endpoint.requests.map(({ query }) => query),
      [`ASK { ?s a ?o. FILTER STRSTARTS(STR(?s), "http://127.0.0.1:${port}/") }`],
    );
  });

  it('should not put a forged X-Forwarded-Host header in a query', async () => {
    const res = await instance.fetch('/person/amy', {
      host: 'example.org',
      headers: { 'x-forwarded-host': 'example.org"}{x' },
    });
    strictEqual(res.status, 404);
    // The forged host is not used: the IRI is built from the `Host` header
    deepStrictEqual(
      endpoint.requests.map(({ query }) => query),
      ['ASK { <http://example.org/person/amy> ?p ?o }'],
    );
  });

  it('should not put an unsafe path in a query', async () => {
    const res = await instance.fetch('/a|b', { host: 'example.org' });
    strictEqual(res.status, 404);
    strictEqual(endpoint.requests.length, 0);
  });

  it('should match containers by prefix, not with a regular expression', async () => {
    const res = await instance.fetch('/(a+)+$/', { host: 'example.org' });
    strictEqual(res.status, 404);
    deepStrictEqual(
      endpoint.requests.map(({ query }) => query),
      ['ASK { ?s a ?o. FILTER STRSTARTS(STR(?s), "http://example.org/(a+)+$/") }'],
    );
  });
});
