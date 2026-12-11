import { deepStrictEqual, strictEqual } from 'node:assert';
import { describe, it } from 'node:test';

import { startFakeSparqlEndpoint, startTestInstance } from 'trifid-core/test';

import entityRendererTrifidPlugin from '../index.ts';

const html = { accept: 'text/html' };

// IRIs can have any scheme: these are valid in N-Triples
const description = `<http://example.org/amy> <http://schema.org/name> "Amy" .
<http://example.org/amy> <http://schema.org/knows> <javascript:alert(document.domain)> .
<http://example.org/amy> <http://schema.org/knows> <JavaScript:alert(1)> .
<http://example.org/amy> <http://schema.org/sameAs> <http://example.org/bob> .
`;

// The SPARQL results are JSON: their IRIs could even have spaces around them
const graphs = [
  'javascript:alert(2)',
  'JavaScript:alert(3)',
  ' javascript:alert(4)',
  'http://example.org/people',
];

/**
 * Start an instance whose endpoint gives IRIs with unsafe schemes, in the
 * description of the resource and in its named graphs.
 *
 * @returns The instance and the endpoint.
 */
const start = async () => {
  const endpoint = await startFakeSparqlEndpoint((request) => {
    if (request.query.startsWith('ASK')) {
      return {
        contentType: 'application/sparql-results+json',
        body: JSON.stringify({ head: {}, boolean: true }),
      };
    }
    if (request.query.startsWith('DESCRIBE')) {
      return { contentType: 'application/n-triples', body: description };
    }
    if (request.query.includes('GRAPH ?graph')) {
      return {
        contentType: 'application/sparql-results+json',
        body: JSON.stringify({
          head: { vars: ['graph', 'count'] },
          results: {
            bindings: graphs.map((graph) => ({
              graph: { type: 'uri', value: graph },
              count: { type: 'literal', value: '1' },
            })),
          },
        }),
      };
    }
    return {
      contentType: 'application/sparql-results+json',
      body: JSON.stringify({ head: { vars: [] }, results: { bindings: [] } }),
    };
  });
  const instance = await startTestInstance(
    { entityRenderer: { module: entityRendererTrifidPlugin } },
    { config: { globals: { endpoints: { default: { url: endpoint.url } } } } },
  );
  return { endpoint, instance };
};

/**
 * Get a table of the page.
 *
 * @param body The HTML of the page.
 * @param className The class of the table.
 * @returns The HTML of the table, or `undefined` without it.
 */
const table = (body: string, className: string): string | undefined =>
  body.match(new RegExp(`<table class="${className}">([\\s\\S]*?)</table>`))?.[1];

/**
 * Get the targets of the links in some HTML.
 *
 * @param html The HTML.
 * @returns The value of each `href` attribute.
 */
const links = (html: string): string[] =>
  [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1] as string);

describe('@zazuko/trifid-entity-renderer links with unsafe schemes', () => {
  it('should show the named graphs with an unsafe scheme as text', async () => {
    const { endpoint, instance } = await start();
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy', { host: 'example.org', headers: html });

    strictEqual(res.status, 200);
    const namedGraphs = table(res.body, 'metadata-table');
    strictEqual(namedGraphs === undefined, false);
    deepStrictEqual(links(namedGraphs as string), ['http://example.org/people']);
    for (const graph of graphs) {
      strictEqual((namedGraphs as string).includes(`<td>${graph}</td>`), !graph.startsWith('http'));
    }
  });

  for (const path of ['/amy', '/amy?debug=true']) {
    it(`should not link any IRI with an unsafe scheme in the page of \`${path}\``, async () => {
      const { endpoint, instance } = await start();
      await using _endpoint = endpoint;
      await using _instance = instance;

      const res = await instance.fetch(path, { host: 'example.org', headers: html });

      strictEqual(res.status, 200);
      // The IRIs are still shown, but as text
      strictEqual(res.body.includes('javascript:alert(document.domain)'), true);
      const unsafe = links(res.body).filter((link) => /^\s*javascript:/i.test(link));
      deepStrictEqual(unsafe, []);
    });
  }

  it('should show the IRIs with an unsafe scheme as text in the debug table', async () => {
    const { endpoint, instance } = await start();
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy?debug=true', { host: 'example.org', headers: html });

    strictEqual(res.status, 200);
    const debug = table(res.body, 'debug');
    strictEqual(debug === undefined, false);
    strictEqual(
      links(debug as string).some((link) => link === 'http://example.org/bob'),
      true,
    );
    for (const link of links(debug as string)) {
      strictEqual(link.startsWith('http://'), true, link);
    }
    strictEqual((debug as string).includes('javascript:alert(document.domain)'), true);
    strictEqual((debug as string).includes('JavaScript:alert(1)'), true);

    const namedGraphs = table(res.body, 'metadata-table');
    deepStrictEqual(links(namedGraphs as string), ['http://example.org/people']);
  });
});
