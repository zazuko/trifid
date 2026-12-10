import { ok, strictEqual } from 'node:assert';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

import { assertRejection, startTestInstance } from 'trifid-core/test';

import handlerFetchTrifidPlugin from '../index.ts';

import type { ConfigRecord } from 'trifid-core';

const currentDir = dirname(fileURLToPath(import.meta.url));

const startInstance = (config?: ConfigRecord) =>
  startTestInstance({ handlerFetch: { module: handlerFetchTrifidPlugin, config } });

const dataConfig = {
  url: join(currentDir, 'support', 'data.ttl'),
  contentType: 'text/turtle',
  baseIri: 'http://example.com/',
  unionDefaultGraph: true,
};

describe('trifid-handler-fetch', () => {
  describe('bad configuration', () => {
    it('should throw if there is no configuration', async () => {
      await assertRejection(startInstance(), 'Worker initialization error');
    });
  });

  describe('basic tests', () => {
    it('should able to start', async () => {
      await using instance = await startInstance(dataConfig);
      ok(instance.url);
    });

    it('should able to perform a simple GET query', async () => {
      await using instance = await startInstance(dataConfig);
      const response = await instance.fetch(
        `/query?query=${encodeURIComponent('ASK { ?s ?p ?o }')}`,
      );

      strictEqual(response.json<{ boolean: boolean }>().boolean, true);
    });
  });

  it('should able to perform a simple POST query', async () => {
    await using instance = await startInstance(dataConfig);
    const response = await instance.fetch('/query', {
      method: 'POST',
      body: new URLSearchParams({ query: 'ASK { ?s ?p ?o }' }),
    });

    strictEqual(response.json<{ boolean: boolean }>().boolean, true);
  });

  it('should able to perform a simple POST query (content as body)', async () => {
    await using instance = await startInstance(dataConfig);
    const response = await instance.fetch('/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/sparql-query' },
      body: 'ASK { ?s ?p ?o }',
    });

    strictEqual(response.json<{ boolean: boolean }>().boolean, true);
  });

  describe('named graph', () => {
    /**
     * Start an instance with the given configuration, and run an ASK query.
     *
     * @param config Configuration of the plugin.
     * @param query The ASK query.
     * @returns The boolean result of the query.
     */
    const ask = async (config: ConfigRecord, query: string): Promise<boolean> => {
      await using instance = await startInstance(config);
      const response = await instance.fetch(`/query?query=${encodeURIComponent(query)}`);
      return response.json<{ boolean: boolean }>().boolean;
    };

    const graphConfig = {
      url: join(currentDir, 'support', 'data.ttl'),
      contentType: 'text/turtle',
      baseIri: 'http://example.com/',
      graphName: 'http://example.com/graph',
    };

    it('should load the data into the configured named graph', async () => {
      const result = await ask(
        graphConfig,
        'ASK { GRAPH <http://example.com/graph> { ?s ?p ?o } }',
      );
      strictEqual(result, true);
    });

    it('should not load the data into another named graph', async () => {
      const result = await ask(
        graphConfig,
        'ASK { GRAPH <http://example.com/other> { ?s ?p ?o } }',
      );
      strictEqual(result, false);
    });

    it('should ignore the named graph with `unionDefaultGraph`', async () => {
      const result = await ask(
        { ...graphConfig, unionDefaultGraph: true },
        'ASK { GRAPH <http://example.com/graph> { ?s ?p ?o } }',
      );
      strictEqual(result, false);
    });
  });

  describe('loading errors', () => {
    /**
     * Assert that starting an instance with this configuration fails quickly.
     *
     * @param config Configuration of the plugin.
     */
    const assertFailsQuickly = async (config: ConfigRecord) => {
      const start = performance.now();
      await assertRejection(
        (async () => {
          await using _instance = await startInstance(config);
        })(),
        'Worker initialization error',
      );
      // The worker gives up after 30 seconds if it is never told that loading failed
      ok(performance.now() - start < 10000, 'startup should not wait for the timeout');
    };

    it('should fail quickly if the data cannot be parsed', async () => {
      await assertFailsQuickly({
        url: join(currentDir, 'support', 'data.ttl'),
        contentType: 'application/n-triples',
        baseIri: 'http://example.com/',
      });
    });

    it('should fail quickly if the file does not exist', async () => {
      await assertFailsQuickly({
        url: join(currentDir, 'support', 'does-not-exist.ttl'),
        contentType: 'text/turtle',
      });
    });
  });

  it('should answer an invalid query with a 400 error', async () => {
    await using instance = await startInstance(dataConfig);
    const query = encodeURIComponent('SELEC * WHERE { ?s ?p ?o }');
    const response = await instance.fetch(`/query?query=${query}`);

    strictEqual(response.status, 400);
    strictEqual(response.contentType, 'text/plain');
    ok(response.body.length > 0);
  });
});
