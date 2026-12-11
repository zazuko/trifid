import { deepStrictEqual, match, rejects, strictEqual } from 'node:assert';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  createFakeLogger,
  createPluginArgument,
  startFakeSparqlEndpoint,
  startTestInstance,
} from 'trifid-core/test';

import entityRendererTrifidPlugin from '../index.ts';

import type { ConfigRecord } from 'trifid-core';
import type { FakeSparqlRequest, FakeSparqlResponse } from 'trifid-core/test';

const html = { accept: 'text/html' };

/**
 * Answer an ASK query.
 *
 * @param value The answer.
 * @returns The response of the endpoint.
 */
const askResult = (value: boolean): FakeSparqlResponse => ({
  contentType: 'application/sparql-results+json',
  body: JSON.stringify({ head: {}, boolean: value }),
});

/**
 * Answer a SELECT query.
 *
 * @param rows The rows, as variable names and literal values.
 * @returns The response of the endpoint.
 */
const selectResult = (rows: Array<Record<string, string>>): FakeSparqlResponse => ({
  contentType: 'application/sparql-results+json',
  body: JSON.stringify({
    head: { vars: [...new Set(rows.flatMap((row) => Object.keys(row)))] },
    results: {
      bindings: rows.map((row) =>
        Object.fromEntries(
          Object.entries(row).map(([name, value]) => [name, { type: 'literal', value }]),
        ),
      ),
    },
  }),
});

const amy = '<http://example.org/amy> <http://schema.org/name> "Amy" .';

/**
 * The default behaviour of the endpoint: every resource exists, is described
 * by `description`, has no redirect and is in no named graph.
 *
 * @param request The request.
 * @param description The description of the resource, as N-Triples.
 * @returns The response of the endpoint.
 */
const defaultAnswer = (request: FakeSparqlRequest, description = amy): FakeSparqlResponse => {
  if (request.query.startsWith('ASK')) {
    return askResult(true);
  }
  if (request.query.includes('SELECT')) {
    return selectResult([]);
  }
  return { contentType: 'application/n-triples', body: description };
};

/**
 * Start an instance whose endpoint is a fake one.
 *
 * @param answer Answer the queries; `defaultAnswer` by default.
 * @param config The configuration of the entity renderer.
 * @returns The instance, the endpoint and the messages logged by the renderer.
 */
const startWithFakeEndpoint = async (
  answer: (request: FakeSparqlRequest) => FakeSparqlResponse = defaultAnswer,
  config: ConfigRecord = {},
) => {
  const endpoint = await startFakeSparqlEndpoint(answer);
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

/**
 * Find the queries that the endpoint received.
 *
 * @param requests The requests received by the endpoint.
 * @param keyword A keyword the queries start with, or include.
 * @returns The matching queries.
 */
const queriesWith = (requests: FakeSparqlRequest[], keyword: string) =>
  requests.map(({ query }) => query).filter((query) => query.includes(keyword));

describe('@zazuko/trifid-entity-renderer redirects', () => {
  const isRedirectQuery = (request: FakeSparqlRequest) => request.query.includes('http2011');

  it('should redirect with the code and the location given by the redirect query', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint(
      (request) =>
        isRedirectQuery(request)
          ? selectResult([{ responseCode: '301', location: 'http://example.org/new-amy' }])
          : defaultAnswer(request),
      { followRedirects: true },
    );
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy', { host: 'example.org', headers: html });

    strictEqual(res.status, 301);
    strictEqual(res.headers.get('location'), 'http://example.org/new-amy');
    // The IRI of the resource is in the redirect query, and nothing is described
    strictEqual(queriesWith(endpoint.requests, '<http://example.org/amy>').length, 2);
    deepStrictEqual(queriesWith(endpoint.requests, 'DESCRIBE'), []);
  });

  it('should render the resource when the redirect query gives an incomplete result', async () => {
    const { endpoint, instance, messages } = await startWithFakeEndpoint(
      (request) =>
        isRedirectQuery(request) ? selectResult([{ responseCode: '301' }]) : defaultAnswer(request),
      { followRedirects: true },
    );
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy', { host: 'example.org', headers: html });

    strictEqual(res.status, 200);
    strictEqual(res.body.includes('Amy'), true);
    deepStrictEqual(messages.warn, ['Redirect query did not return the expected results']);
  });

  it('should not look for redirects by default', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint();
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy', { host: 'example.org', headers: html });

    strictEqual(res.status, 200);
    strictEqual(endpoint.requests.some(isRedirectQuery), false);
  });
});

describe('@zazuko/trifid-entity-renderer containers', () => {
  const members = [
    '<http://example.org/things/a> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://example.org/Thing> .',
    '<http://example.org/things/b> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://example.org/Thing> .',
  ].join('\n');

  it('should describe the resources whose IRI starts with the IRI of a container', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint((request) =>
      defaultAnswer(request, members),
    );
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/things/', { host: 'example.org', headers: html });

    strictEqual(res.status, 200);
    strictEqual(res.body.includes('<div id="http://example.org/things/a"'), true);
    strictEqual(res.body.includes('<div id="http://example.org/things/b"'), true);
    const [ask] = queriesWith(endpoint.requests, 'ASK');
    strictEqual(ask, 'ASK { ?s a ?o. FILTER STRSTARTS(STR(?s), "http://example.org/things/") }');
    strictEqual(queriesWith(endpoint.requests, 'CONSTRUCT').length, 1);
    deepStrictEqual(queriesWith(endpoint.requests, 'DESCRIBE'), []);
    // The named graphs of a container are not shown
    deepStrictEqual(queriesWith(endpoint.requests, 'GRAPH ?graph'), []);
  });

  it('should describe the IRI with a slash as a resource when `resourceNoSlash` is false', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint(defaultAnswer, {
      resourceNoSlash: false,
    });
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/things/', { host: 'example.org', headers: html });

    strictEqual(res.status, 200);
    deepStrictEqual(queriesWith(endpoint.requests, 'ASK'), [
      'ASK { <http://example.org/things/> ?p ?o }',
    ]);
    deepStrictEqual(queriesWith(endpoint.requests, 'DESCRIBE'), [
      'DESCRIBE <http://example.org/things/>',
    ]);
  });
});

describe('@zazuko/trifid-entity-renderer description query', () => {
  it('should ask for N-Quads when the accept header of the query is empty', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint(defaultAnswer, {
      resourceGraphQueryAcceptHeader: '',
    });
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy', { host: 'example.org', headers: html });

    strictEqual(res.status, 200);
    const describe = endpoint.requests.find(({ query }) => query.startsWith('DESCRIBE'));
    strictEqual(describe?.headers.accept, 'application/n-quads');
  });

  it('should read a content type with parameters and in upper case', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint((request) =>
      request.query.startsWith('DESCRIBE')
        ? { contentType: 'Text/Turtle; charset=UTF-8', body: amy }
        : defaultAnswer(request),
    );
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy?format=nt', { host: 'example.org' });

    strictEqual(res.status, 200);
    strictEqual(res.body.trim(), amy);
  });

  it('should log the error and answer with a 502 when the endpoint fails', async () => {
    const { endpoint, instance, messages } = await startWithFakeEndpoint((request) =>
      request.query.startsWith('DESCRIBE')
        ? { status: 500, contentType: 'text/plain', body: 'Internal error' }
        : defaultAnswer(request),
    );
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy', { host: 'example.org', headers: html });

    strictEqual(res.status, 502);
    strictEqual(res.body, 'Bad Gateway');
    strictEqual(messages.error.length, 1);
    match(
      String(messages.error[0]),
      /The SPARQL endpoint answered with 500 Internal Server Error: Internal error/,
    );
  });

  it('should log the error and answer with a 502 when the description cannot be read', async () => {
    const { endpoint, instance, messages } = await startWithFakeEndpoint((request) =>
      request.query.startsWith('DESCRIBE')
        ? { contentType: 'application/n-triples', body: '<http://example.org/amy> broken' }
        : defaultAnswer(request),
    );
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy', { host: 'example.org', headers: html });

    strictEqual(res.status, 502);
    strictEqual(res.body, 'Bad Gateway');
    strictEqual(messages.error.length, 1);
  });

  it('should answer with a 502 when the description cannot be read, in every RDF format', async () => {
    const { endpoint, instance, messages } = await startWithFakeEndpoint((request) =>
      request.query.startsWith('DESCRIBE')
        ? { contentType: 'application/n-triples', body: '<http://example.org/amy> broken' }
        : defaultAnswer(request),
    );
    await using _endpoint = endpoint;
    await using _instance = instance;

    for (const format of ['ttl', 'xml', 'trig', 'jsonld', 'csv', 'nt']) {
      const res = await instance.fetch(`/amy?format=${format}`, { host: 'example.org' });

      strictEqual(res.status, 502, format);
      strictEqual(res.body, 'Bad Gateway', format);
    }
    strictEqual(messages.error.length, 6);
  });

  it('should answer with a 502 when the existence query fails', async () => {
    const { endpoint, instance, messages } = await startWithFakeEndpoint(() => ({
      status: 503,
      contentType: 'text/plain',
      body: 'Unavailable',
    }));
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy', { host: 'example.org', headers: html });

    strictEqual(res.status, 502);
    strictEqual(res.body, 'Bad Gateway');
    strictEqual(messages.error.length, 1);
  });

  it('should give the other errors to the errors handler of Trifid', async () => {
    await using endpoint = await startFakeSparqlEndpoint(defaultAnswer);
    const { logger, messages } = createFakeLogger();
    await using instance = await startTestInstance(
      {
        entityRenderer: {
          module: async (trifid) =>
            entityRendererTrifidPlugin({
              ...trifid,
              logger,
              render: async () => {
                throw new Error('The template is broken');
              },
            }),
        },
      },
      { config: { globals: { endpoints: { default: { url: endpoint.url } } } } },
    );

    const res = await instance.fetch('/amy', { host: 'example.org', headers: html });

    strictEqual(res.status, 500);
    strictEqual(res.body, 'Internal Server Error');
    // Logged by the errors handler of Trifid, not by the plugin
    strictEqual(messages.error.length, 0);
  });
});

describe('@zazuko/trifid-entity-renderer endpoint switch', () => {
  /**
   * Get the cookie sent with the ASK query.
   *
   * @param requests The requests received by the endpoint.
   * @returns The cookie header.
   */
  const askCookie = (requests: FakeSparqlRequest[]) =>
    requests.find(({ query }) => query.startsWith('ASK'))?.headers.cookie;

  it('should forward the requested endpoint name in a cookie when allowed', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint(defaultAnswer, {
      allowEndpointSwitch: true,
    });
    await using _endpoint = endpoint;
    await using _instance = instance;

    const fromQuery = await instance.fetch('/amy?endpoint=other!', {
      host: 'example.org',
      headers: html,
    });
    strictEqual(fromQuery.status, 200);
    // The name is cleaned before being put in the cookie
    strictEqual(askCookie(endpoint.requests), 'i18n=en; endpointName=other');

    endpoint.reset();
    await instance.fetch('/amy', {
      host: 'example.org',
      headers: { ...html, cookie: 'endpointName=saved' },
    });
    strictEqual(askCookie(endpoint.requests), 'i18n=en; endpointName=saved');

    endpoint.reset();
    await instance.fetch('/amy?endpoint=default', { host: 'example.org', headers: html });
    strictEqual(askCookie(endpoint.requests), 'i18n=en');
  });

  it('should not forward the endpoint name by default', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint();
    await using _endpoint = endpoint;
    await using _instance = instance;

    await instance.fetch('/amy?endpoint=other', { host: 'example.org', headers: html });

    strictEqual(askCookie(endpoint.requests), 'i18n=en');
  });
});

describe('@zazuko/trifid-entity-renderer query parameters', () => {
  it('should render the resource when its query parameters are repeated', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint(defaultAnswer, {
      allowEndpointSwitch: true,
    });
    await using _endpoint = endpoint;
    await using _instance = instance;

    const parameters = [
      'endpoint',
      'lang',
      'highlightLanguage',
      'maxLevel',
      'technicalCues',
      'compactMode',
      'showNamedGraphs',
      'disableSchemaUrlRedirect',
    ]
      .map((name) => `${name}=a&${name}=b`)
      .join('&');
    const res = await instance.fetch(`/amy?${parameters}&format=html&format=ttl`, {
      host: 'example.org',
      headers: html,
    });

    strictEqual(res.status, 200);
    strictEqual(res.headers.get('content-type')?.startsWith('text/html'), true);
    // The first value of the endpoint is forwarded
    const ask = endpoint.requests.find(({ query }) => query.startsWith('ASK'));
    match(ask?.headers.cookie ?? '', /endpointName=a/);
  });

  it('should not read an inherited property as a format', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint();
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy?format=constructor', {
      host: 'example.org',
      headers: { accept: 'text/turtle' },
    });

    strictEqual(res.status, 200);
    strictEqual(res.headers.get('content-type')?.startsWith('text/turtle'), true);
  });
});

describe('@zazuko/trifid-entity-renderer dataset base URLs', () => {
  it('should use the first dataset base URL whose resource exists', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint(
      (request) =>
        request.query.startsWith('ASK')
          ? askResult(request.query === 'ASK { <http://second.example/amy> ?p ?o }')
          : defaultAnswer(request, '<http://second.example/amy> <http://schema.org/name> "Amy" .'),
      { datasetBaseUrl: ['http://first.example/', 'http://second.example/'] },
    );
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy?format=nt', {});

    strictEqual(res.status, 200);
    deepStrictEqual(queriesWith(endpoint.requests, 'ASK'), [
      'ASK { <http://first.example/amy> ?p ?o }',
      'ASK { <http://second.example/amy> ?p ?o }',
    ]);
    deepStrictEqual(queriesWith(endpoint.requests, 'DESCRIBE'), [
      'DESCRIBE <http://second.example/amy>',
    ]);
    // The IRIs of the data are served with the URL of the instance
    strictEqual(res.body.trim(), `<${instance.url}/amy> <http://schema.org/name> "Amy" .`);
  });

  it('should stop at the first dataset base URL whose resource exists', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint(defaultAnswer, {
      datasetBaseUrl: ['http://first.example/', 'http://second.example/'],
    });
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy', { headers: html });

    strictEqual(res.status, 200);
    deepStrictEqual(queriesWith(endpoint.requests, 'ASK'), [
      'ASK { <http://first.example/amy> ?p ?o }',
    ]);
  });

  it('should answer with a 404 when the resource exists under none of them', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint(() => askResult(false), {
      datasetBaseUrl: ['http://first.example/', 'http://second.example/'],
    });
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy', { headers: html });

    strictEqual(res.status, 404);
    strictEqual(endpoint.requests.length, 2);
  });
});

describe('@zazuko/trifid-entity-renderer rewriting without a dataset base URL', () => {
  it('should not rewrite anything in `auto` mode', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint(
      (request) =>
        request.query.includes('http2011')
          ? selectResult([{ responseCode: '301', location: 'http://example.org/new-amy' }])
          : defaultAnswer(request),
      { rewrite: 'auto', followRedirects: true },
    );
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy', { host: 'example.org', headers: html });

    strictEqual(res.status, 301);
    strictEqual(res.headers.get('location'), 'http://example.org/new-amy');
  });

  it('should reject rewriting enabled with `true` at startup', async () => {
    for (const rewrite of [true, 'true']) {
      await rejects(
        entityRendererTrifidPlugin(createPluginArgument({ config: { rewrite } })),
        /Rewriting is enabled but no datasetBaseUrl is configured/,
      );
    }
  });
});

describe('@zazuko/trifid-entity-renderer additionalRewrites', () => {
  const description = [
    '<http://example.org/amy> <http://schema.org/sameAs> <http://other.example/amy> .',
    '<http://example.org/amy> <http://schema.org/url> <http://third.example/amy> .',
  ].join('\n');

  it('should rewrite the configured strings in the description', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint(
      (request) => defaultAnswer(request, description),
      {
        datasetBaseUrl: 'http://example.org/',
        additionalRewrites: [
          'http://other.example/',
          { find: 'http://third.example/', replace: 'http://replaced.example/' },
        ],
      },
    );
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy?format=nt', {});

    strictEqual(res.status, 200);
    deepStrictEqual(res.body.trim().split('\n').sort(), [
      // Without a `replace` value, the string is replaced by the URL of the instance
      `<${instance.url}/amy> <http://schema.org/sameAs> <${instance.url}/amy> .`,
      `<${instance.url}/amy> <http://schema.org/url> <http://replaced.example/amy> .`,
    ]);
  });

  it('should not rewrite anything when rewriting is disabled', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint(
      (request) => defaultAnswer(request, description),
      { additionalRewrites: ['http://other.example/'] },
    );
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy?format=nt', { host: 'example.org' });

    strictEqual(res.status, 200);
    strictEqual(res.body.includes('<http://other.example/amy>'), true);
  });

  it('should reject an invalid configuration at startup', async () => {
    await rejects(
      entityRendererTrifidPlugin(
        createPluginArgument({ config: { additionalRewrites: 'http://other.example/' } }),
      ),
      /The `additionalRewrites` configuration must be an array/,
    );
    for (const value of [null, {}, { replace: 'http://replaced.example/' }]) {
      await rejects(
        entityRendererTrifidPlugin(
          createPluginArgument({ config: { additionalRewrites: [value] } }),
        ),
        /Each additional rewrite must have a `find` value/,
      );
    }
  });
});

describe('@zazuko/trifid-entity-renderer custom template', () => {
  const path = fileURLToPath(new URL('./support/parse-json.hbs', import.meta.url));

  it('should let the template read the JSON-LD of a resource with `parseJson`', async () => {
    const { endpoint, instance } = await startWithFakeEndpoint(defaultAnswer, { path });
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy', { host: 'example.org', headers: html });

    strictEqual(res.status, 200);
    match(res.body, /<name>Amy<\/name>/);
  });

  it('should let the template read the nodes of the JSON-LD from `@graph`', async () => {
    const description = [
      '<http://example.org/amy> <http://schema.org/knows> _:friend .',
      '_:friend <http://schema.org/name> "Bob" .',
    ].join('\n');
    const { endpoint, instance } = await startWithFakeEndpoint(
      (request) => defaultAnswer(request, description),
      { path },
    );
    await using _endpoint = endpoint;
    await using _instance = instance;

    const res = await instance.fetch('/amy', { host: 'example.org', headers: html });

    strictEqual(res.status, 200);
    match(res.body, /<node>http:\/\/example\.org\/amy<\/node>/);
    match(res.body, /<node>_:[^<]+<\/node>/);
  });
});
