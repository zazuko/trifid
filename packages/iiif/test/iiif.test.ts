import { deepStrictEqual, strictEqual } from 'node:assert';
import { readFileSync } from 'node:fs';
import { describe, it, before } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  assertRejection,
  createFakeLogger,
  createPluginArgument,
  startFakeSparqlEndpoint,
  startTestInstance,
} from 'trifid-core/test';
import fetchHandler from 'trifid-handler-fetch';

import type { ConfigRecord } from 'trifid-core';
import type { FakeSparqlRequest, FakeSparqlResponse } from 'trifid-core/test';

import trifidPluginFactory, { preloadDocument } from '../index.ts';

const examplePath = (name: string) =>
  fileURLToPath(new URL(`../examples/${name}`, import.meta.url));

/**
 * The manifest of the example, as the plugin gives it.
 */
const expectedManifest = JSON.parse(readFileSync(examplePath('manifest.json'), 'utf8'));

const manifestIri = 'https://example.org/iiif/walk';

/**
 * Start an instance that serves the example data as a SPARQL endpoint on
 * `/query`, which is the default endpoint, with the plugin.
 *
 * @param config The configuration of the plugin.
 * @param paths The paths of the plugin.
 * @returns The instance.
 */
const startExample = (config: ConfigRecord = {}, paths?: string[]) =>
  startTestInstance(
    {
      endpoint: {
        module: fetchHandler,
        paths: ['/query'],
        methods: ['GET', 'POST'],
        config: { url: examplePath('manifest.ttl'), contentType: 'text/turtle' },
      },
      iiif: {
        module: trifidPluginFactory,
        config,
        ...(paths && { paths, methods: ['GET'] }),
      },
    },
    { config: { globals: { endpoints: { default: { url: '/query' } } } } },
  );

const askResult = (value: boolean): FakeSparqlResponse => ({
  contentType: 'application/sparql-results+json',
  body: JSON.stringify({ head: {}, boolean: value }),
});

/**
 * Start an instance whose plugin queries a fake endpoint.
 *
 * @param answer Answer the queries.
 * @param config The configuration of the plugin; it uses the default endpoint without `endpointUrl`.
 * @returns The instance, the endpoint and the messages logged by the plugin.
 */
const startWithFakeEndpoint = async (
  answer: (request: FakeSparqlRequest) => FakeSparqlResponse | Promise<FakeSparqlResponse>,
  config: (endpointUrl: string) => ConfigRecord = () => ({}),
) => {
  const endpoint = await startFakeSparqlEndpoint(answer);
  const { logger, messages } = createFakeLogger();
  const instance = await startTestInstance(
    {
      iiif: {
        module: async (trifid) => trifidPluginFactory({ ...trifid, logger }),
        config: config(endpoint.url),
      },
    },
    { config: { globals: { endpoints: { default: { url: endpoint.url } } } } },
  );
  return { endpoint, instance, messages };
};

describe('@zazuko/trifid-plugin-iiif', () => {
  before(() => {
    // Framing loads the IIIF context and the contexts it references: they are
    // read from a copy, instead of the network
    const contexts = JSON.parse(
      readFileSync(new URL('./support/contexts.json', import.meta.url), 'utf8'),
    ) as Record<string, unknown>;
    for (const [url, document] of Object.entries(contexts)) {
      preloadDocument(url, document);
    }
  });

  describe('configuration', () => {
    it('should need an endpoint', async () => {
      await assertRejection(
        trifidPluginFactory(createPluginArgument()),
        "The IIIF plugin needs an `endpointUrl`, or a SPARQL endpoint named 'default' in `globals.endpoints`",
      );
    });

    it('should need the configured endpoint to exist', async () => {
      await assertRejection(
        trifidPluginFactory(
          createPluginArgument({
            config: { endpoint: 'images', endpoints: { default: { url: '/query' } } },
          }),
        ),
        /a SPARQL endpoint named 'images'/,
      );
    });

    it('should reject options that are not strings', async () => {
      await assertRejection(
        trifidPluginFactory(createPluginArgument({ config: { endpointUrl: 42 } })),
        'The `endpointUrl` option of the IIIF plugin must be a string',
      );
    });
  });

  describe('example', () => {
    it('should give the manifest, from the `uri` query parameter', async () => {
      await using instance = await startExample();
      const res = await instance.fetch(`/iiif/?uri=${encodeURIComponent(manifestIri)}`);

      strictEqual(res.status, 200);
      strictEqual(
        res.headers.get('content-type'),
        'application/ld+json; profile="http://iiif.io/api/presentation/3/context.json"; charset=utf-8',
      );
      deepStrictEqual(JSON.parse(res.body), expectedManifest);
    });

    it('should give a manifest in the IIIF format', async () => {
      await using instance = await startExample();
      const manifest = JSON.parse(
        (await instance.fetch(`/iiif/?uri=${encodeURIComponent(manifestIri)}`)).body,
      );

      strictEqual(manifest['@context'], 'http://iiif.io/api/presentation/3/context.json');
      strictEqual(manifest.type, 'Manifest');
      deepStrictEqual(manifest.label, {
        en: ['A walk in the park'],
        fr: ['Une promenade au parc'],
      });
      // The canvases keep the order of the list
      deepStrictEqual(
        manifest.items.map((canvas: { id: string }) => canvas.id),
        [1, 2, 3].map((index) => `${manifestIri}/canvas/${index}`),
      );
      const [entrance, pond, ducks] = manifest.items;
      // The numbers are JSON numbers
      strictEqual(entrance.height, 3000);
      strictEqual(ducks.duration, 12.5);
      const annotation = entrance.items[0].items[0];
      strictEqual(annotation.type, 'Annotation');
      strictEqual(annotation.motivation, 'painting');
      strictEqual(annotation.target, entrance.id);
      deepStrictEqual(annotation.body.service, [
        {
          id: 'https://example.org/images/entrance',
          type: 'ImageService3',
          profile: 'level1',
          height: 3000,
          width: 4000,
        },
      ]);
      // An image without a service, and a video
      strictEqual(pond.items[0].items[0].body.service, undefined);
      strictEqual(ducks.items[0].items[0].body.type, 'Video');
    });

    it('should give the manifest from the path, with `uriPrefix`', async () => {
      await using instance = await startExample({ uriPrefix: 'https://example.org' }, ['/iiif/*']);
      const res = await instance.fetch('/iiif/walk');

      strictEqual(res.status, 200);
      deepStrictEqual(JSON.parse(res.body), expectedManifest);
    });

    it('should answer with a 404 for a resource that is not a manifest', async () => {
      await using instance = await startExample();
      const res = await instance.fetch(
        `/iiif/?uri=${encodeURIComponent('https://example.org/iiif/not-a-manifest')}`,
      );

      strictEqual(res.status, 404);
    });

    it('should answer with a 404 without a resource', async () => {
      await using instance = await startExample();

      strictEqual((await instance.fetch('/iiif/')).status, 404);
      strictEqual((await instance.fetch('/iiif/?uri=')).status, 404);
      // A repeated parameter is not one IRI
      strictEqual((await instance.fetch('/iiif/?uri=a&uri=b')).status, 404);
    });
  });

  describe('queries', () => {
    it('should not put an IRI that cannot be used in a query', async () => {
      const { endpoint, instance } = await startWithFakeEndpoint(() => askResult(true));
      await using _endpoint = endpoint;
      await using _instance = instance;

      for (const uri of [
        'http://example.org/a> } ASK { ?s ?p ?o',
        'http://example.org/a b',
        'not an IRI',
      ]) {
        const res = await instance.fetch(`/iiif/?uri=${encodeURIComponent(uri)}`);
        strictEqual(res.status, 404, uri);
      }
      strictEqual(endpoint.requests.length, 0);
    });

    it('should send the queries with POST, and ask for N-Triples or Turtle', async () => {
      const { endpoint, instance } = await startWithFakeEndpoint((request) =>
        request.query.includes('ASK') ? askResult(true) : { contentType: 'text/turtle', body: '' },
      );
      await using _endpoint = endpoint;
      await using _instance = instance;

      await instance.fetch(`/iiif/?uri=${encodeURIComponent(manifestIri)}`);

      strictEqual(endpoint.requests.length, 2);
      for (const request of endpoint.requests) {
        strictEqual(request.method, 'POST');
      }
      strictEqual(endpoint.requests[1]?.headers.accept, 'application/n-triples, text/turtle;q=0.9');
    });

    it('should answer a manifest without canvases, without describing anything', async () => {
      const { endpoint, instance } = await startWithFakeEndpoint((request) =>
        request.query.includes('ASK')
          ? askResult(true)
          : { contentType: 'application/n-triples', body: '' },
      );
      await using _endpoint = endpoint;
      await using _instance = instance;

      const res = await instance.fetch(`/iiif/?uri=${encodeURIComponent(manifestIri)}`);

      strictEqual(res.status, 200);
      // The ASK and the structure, but no DESCRIBE without resources
      deepStrictEqual(
        endpoint.requests.map((request) => request.query.match(/ASK|CONSTRUCT|DESCRIBE/)?.[0]),
        ['ASK', 'CONSTRUCT'],
      );
    });

    it('should answer with an error, without stopping, when the endpoint fails', async () => {
      // The first query succeeds, and the endpoint fails on the next ones
      const { endpoint, instance } = await startWithFakeEndpoint((request) =>
        request.query.includes('ASK')
          ? askResult(true)
          : { status: 500, contentType: 'text/plain', body: 'Endpoint error' },
      );
      await using _endpoint = endpoint;
      await using _instance = instance;

      const res = await instance.fetch(`/iiif/?uri=${encodeURIComponent(manifestIri)}`);
      strictEqual(res.status, 500);

      // The instance still answers
      endpoint.respond(() => askResult(false));
      strictEqual(
        (await instance.fetch(`/iiif/?uri=${encodeURIComponent(manifestIri)}`)).status,
        404,
      );
    });

    it('should query a configured endpoint by name', async () => {
      const endpoint = await startFakeSparqlEndpoint(() => askResult(false));
      await using _endpoint = endpoint;
      await using instance = await startTestInstance(
        { iiif: { module: trifidPluginFactory, config: { endpoint: 'images' } } },
        {
          config: {
            globals: {
              endpoints: {
                default: { url: 'http://127.0.0.1:1/query' },
                images: { url: endpoint.url },
              },
            },
          },
        },
      );

      const res = await instance.fetch(`/iiif/?uri=${encodeURIComponent(manifestIri)}`);

      strictEqual(res.status, 404);
      strictEqual(endpoint.requests.length, 1);
    });

    it('should query the endpoint of `endpointUrl`, with its credentials', async () => {
      const { endpoint, instance } = await startWithFakeEndpoint(
        (request) =>
          request.query.includes('ASK')
            ? askResult(true)
            : { contentType: 'application/n-triples', body: '' },
        (endpointUrl) => ({ endpointUrl, endpointUser: 'user', endpointPassword: 'secret' }),
      );
      await using _endpoint = endpoint;
      await using _instance = instance;

      const res = await instance.fetch(`/iiif/?uri=${encodeURIComponent(manifestIri)}`);

      strictEqual(res.status, 200);
      const authorization = `Basic ${Buffer.from('user:secret').toString('base64')}`;
      for (const request of endpoint.requests) {
        strictEqual(request.method, 'POST');
        strictEqual(request.headers.authorization, authorization);
      }
      strictEqual(endpoint.requests[1]?.headers.accept, 'application/n-triples, text/turtle;q=0.9');
    });

    it('should answer with an error when the endpoint of `endpointUrl` fails', async () => {
      const { endpoint, instance } = await startWithFakeEndpoint(
        () => ({ status: 503, contentType: 'text/plain', body: 'Unavailable' }),
        (endpointUrl) => ({ endpointUrl }),
      );
      await using _endpoint = endpoint;
      await using _instance = instance;

      const res = await instance.fetch(`/iiif/?uri=${encodeURIComponent(manifestIri)}`);

      strictEqual(res.status, 500);
    });
  });
});
