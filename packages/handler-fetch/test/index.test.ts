import { ok, strictEqual } from 'node:assert';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

import trifidCore, { getListenerURL, assertRejection } from 'trifid-core';

import handlerFetchTrifidPlugin from '../index.ts';

import type { FastifyInstance } from 'fastify';

import type { ConfigRecord } from 'trifid-core';

const currentDir = dirname(fileURLToPath(import.meta.url));

const createTrifidInstance = async (config?: ConfigRecord) => {
  return await trifidCore(
    {
      server: {
        listener: {
          port: 0,
        },
        logLevel: 'warn',
      },
    },
    {
      handlerFetch: {
        module: handlerFetchTrifidPlugin,
        config,
      },
    },
  );
};

describe('trifid-handler-fetch', () => {
  describe('bad configuration', () => {
    it('should throw if there is no configuration', async () => {
      return assertRejection(createTrifidInstance());
    });
  });

  describe('basic tests', () => {
    it('should able to start', async () => {
      const trifidInstance = await createTrifidInstance({
        url: join(currentDir, 'support', 'data.ttl'),
        contentType: 'text/turtle',
        baseIri: 'http://example.com/',
        unionDefaultGraph: true,
      });
      let trifidListener: FastifyInstance | undefined;

      try {
        trifidListener = await trifidInstance.start();
        throw new Error('should have thrown');
      } catch (e) {
        strictEqual((e as Error).message, 'should have thrown');
      } finally {
        if (trifidListener) {
          await trifidListener.close();
        }
      }
    });

    it('should able to perform a simple GET query', async () => {
      const trifidInstance = await createTrifidInstance({
        url: join(currentDir, 'support', 'data.ttl'),
        contentType: 'text/turtle',
        baseIri: 'http://example.com/',
        unionDefaultGraph: true,
      });
      let trifidListener: FastifyInstance | undefined;

      let errored = false;

      try {
        trifidListener = await trifidInstance.start();

        const pluginUrl = `${getListenerURL(trifidListener)}/query?query=ASK%20%7B%20%3Fs%20%3Fp%20%3Fo%20%7D`;
        const response = await fetch(pluginUrl);
        const jsonResponse = await response.json();
        strictEqual(jsonResponse.boolean, true);
      } catch {
        errored = true;
      } finally {
        if (trifidListener) {
          await trifidListener.close();
        }
      }

      strictEqual(errored, false);
    });
  });

  it('should able to perform a simple POST query', async () => {
    const trifidInstance = await createTrifidInstance({
      url: join(currentDir, 'support', 'data.ttl'),
      contentType: 'text/turtle',
      baseIri: 'http://example.com/',
      unionDefaultGraph: true,
    });
    let trifidListener;

    let errored = false;

    try {
      trifidListener = await trifidInstance.start();

      const pluginUrl = `${getListenerURL(trifidListener)}/query`;
      const formData = new URLSearchParams();
      formData.append('query', 'ASK { ?s ?p ?o }');
      const response = await fetch(pluginUrl, {
        method: 'POST',
        body: formData,
      });
      const jsonResponse = await response.json();
      strictEqual(jsonResponse.boolean, true);
    } catch {
      errored = true;
    } finally {
      if (trifidListener) {
        await trifidListener.close();
      }
    }

    strictEqual(errored, false);
  });

  it('should able to perform a simple POST query (content as body)', async () => {
    const trifidInstance = await createTrifidInstance({
      url: join(currentDir, 'support', 'data.ttl'),
      contentType: 'text/turtle',
      baseIri: 'http://example.com/',
      unionDefaultGraph: true,
    });
    let trifidListener;

    let errored = false;

    try {
      trifidListener = await trifidInstance.start();

      const pluginUrl = `${getListenerURL(trifidListener)}/query`;
      const response = await fetch(pluginUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/sparql-query',
        },
        body: 'ASK { ?s ?p ?o }',
      });
      const jsonResponse = await response.json();
      strictEqual(jsonResponse.boolean, true);
    } catch {
      errored = true;
    } finally {
      if (trifidListener) {
        await trifidListener.close();
      }
    }

    strictEqual(errored, false);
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
      const trifidInstance = await createTrifidInstance(config);
      const trifidListener = await trifidInstance.start();
      try {
        const pluginUrl = `${getListenerURL(trifidListener)}/query?query=${encodeURIComponent(query)}`;
        const response = await fetch(pluginUrl);
        const jsonResponse = await response.json();
        return jsonResponse.boolean;
      } finally {
        await trifidListener.close();
      }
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
          const trifidInstance = await createTrifidInstance(config);
          const trifidListener = await trifidInstance.start();
          await trifidListener.close();
        })(),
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
    const trifidInstance = await createTrifidInstance({
      url: join(currentDir, 'support', 'data.ttl'),
      contentType: 'text/turtle',
      baseIri: 'http://example.com/',
      unionDefaultGraph: true,
    });
    const trifidListener = await trifidInstance.start();
    try {
      const query = encodeURIComponent('SELEC * WHERE { ?s ?p ?o }');
      const response = await fetch(`${getListenerURL(trifidListener)}/query?query=${query}`);
      const body = await response.text();

      strictEqual(response.status, 400);
      strictEqual(response.headers.get('content-type')?.split(';')[0], 'text/plain');
      strictEqual(body.length > 0, true);
    } finally {
      await trifidListener.close();
    }
  });
});
