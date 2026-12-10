import { strictEqual } from 'node:assert';
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';

import {
  assertRejection,
  createPluginArgument,
  startFakeSparqlEndpoint,
  startTestInstance,
} from 'trifid-core/test';
import type { FakeSparqlEndpoint, TestInstance } from 'trifid-core/test';

import trifidPluginFactory from '../index.ts';

describe('@zazuko/trifid-plugin-iiif', () => {
  describe('Trifid plugin', () => {
    it('should throw an error if no endpoint parameter is provided', async () => {
      await assertRejection(
        trifidPluginFactory(createPluginArgument()),
        'missing endpointUrl parameter',
      );
    });
  });

  describe('Trifid instance', () => {
    let instance: TestInstance;

    // A local SPARQL endpoint: it answers `false` to every ASK query
    let endpoint: FakeSparqlEndpoint;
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
      endpoint.respond(answerFalse);
      instance = await startTestInstance({
        iiif: { module: trifidPluginFactory, config: { endpointUrl: endpoint.url } },
      });
    });

    afterEach(async () => {
      await instance.close();
    });

    it('should 404', async () => {
      const res = await instance.fetch('/iiif/');
      strictEqual(res.status, 404);
    });

    it('should 404 for a resource that is not a manifest', async () => {
      const res = await instance.fetch('/iiif/?uri=http://example.org/data');
      strictEqual(res.status, 404);
    });

    it('should answer with an error if the endpoint fails', async () => {
      endpoint.respond(() => ({ status: 500, body: 'Endpoint error' }));
      const res = await instance.fetch('/iiif/?uri=http://example.org/data');
      strictEqual(res.status, 500);
    });
  });
});
