import { deepStrictEqual, ok, rejects, strictEqual } from 'node:assert';
import { EventEmitter } from 'node:events';
import { copyFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { Worker } from 'node:worker_threads';

import {
  assertRejection,
  createFakeLogger,
  createPluginArgument,
  startFakeSparqlEndpoint,
  startTestInstance,
} from 'trifid-core/test';

import handlerFetchTrifidPlugin from '../index.ts';
import { performOxigraphQuery } from '../lib/query.ts';

import type { ConfigRecord, TrifidPlugin } from 'trifid-core';

const currentDir = dirname(fileURLToPath(import.meta.url));
const dataPath = join(currentDir, 'support', 'data.ttl');

const dataConfig = {
  url: dataPath,
  contentType: 'text/turtle',
  baseIri: 'http://example.com/',
  unionDefaultGraph: true,
};

const ask = encodeURIComponent('ASK { ?s ?p ?o }');

/**
 * Start an instance with the plugin, whose messages are recorded.
 *
 * @param config The configuration of the plugin.
 * @param module Wrap the plugin, for example to decorate the server first.
 * @returns The instance and the messages logged by the plugin.
 */
const startInstance = async (
  config: ConfigRecord,
  module: (plugin: TrifidPlugin) => TrifidPlugin = (plugin) => plugin,
) => {
  const { logger, messages } = createFakeLogger();
  const instance = await startTestInstance({
    handlerFetch: {
      module: module(async (trifid) => handlerFetchTrifidPlugin({ ...trifid, logger })),
      config,
    },
  });
  return { instance, messages };
};

/**
 * Wait until a condition is true.
 *
 * @param condition The condition.
 */
const waitFor = async (condition: () => boolean) => {
  while (!condition()) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

describe('trifid-handler-fetch configuration', () => {
  it('should reject an unknown query log level, before starting the worker', async () => {
    await rejects(
      handlerFetchTrifidPlugin(
        createPluginArgument({ config: { ...dataConfig, queryLogLevel: 'loud' } }),
      ),
      { message: 'Invalid queryLogLevel: loud' },
    );
  });

  it('should log the queries at the configured level', async () => {
    const { instance, messages } = await startInstance({ ...dataConfig, queryLogLevel: 'info' });
    await using _instance = instance;

    await instance.fetch(`/query?query=${ask}`);

    ok(
      messages.info.includes('Received query via GET:\nASK { ?s ?p ?o }'),
      JSON.stringify(messages.info),
    );
  });

  it('should load the data with `unionDefaultGraph` given as a string', async () => {
    const { instance } = await startInstance({
      ...dataConfig,
      unionDefaultGraph: 'true',
      graphName: 'http://example.com/graph',
    });
    await using _instance = instance;

    const query = encodeURIComponent('ASK { GRAPH <http://example.com/graph> { ?s ?p ?o } }');
    const response = await instance.fetch(`/query?query=${query}`);

    // The data is in the default graph, not in the named graph
    strictEqual(response.json<{ boolean: boolean }>().boolean, false);
  });

  it('should load the data from an HTTP URL', async () => {
    await using endpoint = await startFakeSparqlEndpoint(() => ({
      contentType: 'text/turtle',
      body: '<http://example.com/remote> <http://example.com/p> "remote" .',
    }));
    const { instance } = await startInstance({ url: endpoint.url, contentType: 'text/turtle' });
    await using _instance = instance;

    const query = encodeURIComponent('ASK { <http://example.com/remote> ?p "remote" }');
    const response = await instance.fetch(`/query?query=${query}`);

    strictEqual(response.json<{ boolean: boolean }>().boolean, true);
    strictEqual(endpoint.requests.length, 1);
  });

  it('should fail to start, and log why, when the worker crashes', async () => {
    const { logger, messages } = createFakeLogger();

    await assertRejection(
      startTestInstance({
        handlerFetch: {
          module: async (trifid) => handlerFetchTrifidPlugin({ ...trifid, logger }),
          // A graph name that is not an IRI makes the worker throw
          config: { ...dataConfig, unionDefaultGraph: false, graphName: 'not an IRI' },
        },
      }),
      'Worker initialization error',
    );

    strictEqual(messages.error.length, 1);
    ok(messages.error[0]?.startsWith('Error from worker: '), messages.error[0]);
  });
});

describe('trifid-handler-fetch requests', () => {
  it('should answer with a 400 without a query', async () => {
    const { instance } = await startInstance(dataConfig);
    await using _instance = instance;

    const get = await instance.fetch('/query');
    const post = await instance.fetch('/query', { method: 'POST' });

    for (const response of [get, post]) {
      strictEqual(response.status, 400);
      strictEqual(response.body, 'Missing query parameter');
    }
  });

  it('should read a JSON body without a `query` field as the query', async () => {
    const { instance, messages } = await startInstance(dataConfig);
    await using _instance = instance;

    const response = await instance.fetch('/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ q: 'ASK { ?s ?p ?o }' }),
    });

    // The JSON document is not a query
    strictEqual(response.status, 400);
    ok(messages.debug.includes('Received query via POST:\n{"q":"ASK { ?s ?p ?o }"}'));
  });

  it('should give the results with the time of the query', async () => {
    const { instance } = await startInstance(dataConfig);
    await using _instance = instance;

    const response = await instance.fetch(`/query?query=${ask}`);

    strictEqual(response.contentType, 'application/sparql-results+json');
    ok(
      /^handler-fetch;dur=[\d.]+;desc="Query execution time"$/.test(
        response.headers.get('server-timing') ?? '',
      ),
      response.headers.get('server-timing') ?? '',
    );
  });

  it('should add the query to the OpenTelemetry span of the request', async () => {
    const attributes: Record<string, unknown> = {};
    const events: Array<{ name: string; attributes?: Record<string, unknown> }> = [];
    const span = {
      setAttribute: (key: string, value: unknown) => {
        attributes[key] = value;
      },
      addEvent: (name: string, eventAttributes?: Record<string, unknown>) => {
        events.push({ name, attributes: eventAttributes });
      },
    };
    const { instance } = await startInstance(dataConfig, (plugin) => async (trifid) => {
      // Decorate the requests as the OpenTelemetry instrumentation of Fastify does
      trifid.server.decorateRequest('opentelemetry', () => ({ span }));
      return plugin(trifid);
    });
    await using _instance = instance;

    const response = await instance.fetch(`/query?query=${ask}`);

    strictEqual(response.status, 200);
    deepStrictEqual(attributes, { 'db.system': 'sparql' });
    deepStrictEqual(events, [
      { name: 'sparql.query', attributes: { statement: 'ASK { ?s ?p ?o }' } },
    ]);
  });

  it('should answer with a 500 once the worker has stopped', async () => {
    const { logger, messages } = createFakeLogger();
    const trifidEvents = new EventEmitter();
    const plugin = await handlerFetchTrifidPlugin(
      createPluginArgument({ config: dataConfig, logger, trifidEvents }),
    );
    const handler = await plugin!.routeHandler!();

    trifidEvents.emit('close');
    await waitFor(() => messages.info.some((message) => message.startsWith('Worker exited')));

    const reply = {
      statusCode: 0,
      body: undefined as unknown,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      send(body: unknown) {
        this.body = body;
        return this;
      },
    };
    await handler({ method: 'GET', query: { query: 'ASK {}' } } as never, reply as never);

    strictEqual(reply.statusCode, 500);
    strictEqual(reply.body, 'Worker is not ready');
    deepStrictEqual(messages.error, ['Worker is not ready']);
  });
});

/**
 * A query that takes far longer than any test: it counts the solutions of 8
 * cross-joined patterns.
 */
const endlessQuery = encodeURIComponent(
  `SELECT (COUNT(*) AS ?count) WHERE { ${Array.from({ length: 8 }, (_, i) => `?s${i} ?p${i} ?o${i}`).join(' . ')} }`,
);

/**
 * A query that takes a few hundred milliseconds.
 */
const slowQuery = encodeURIComponent(
  `SELECT (COUNT(*) AS ?count) WHERE { ${Array.from({ length: 5 }, (_, i) => `?s${i} ?p${i} ?o${i}`).join(' . ')} }`,
);

/**
 * A query that takes a few tens of milliseconds: well below the second after
 * which a running query whose client goes away is stopped, even on a slow
 * machine (the query above can take more than a second there).
 */
const shortQuery = encodeURIComponent(
  `SELECT (COUNT(*) AS ?count) WHERE { ?t a ?c . ${Array.from({ length: 4 }, (_, i) => `?s${i} ?p${i} ?o${i}`).join(' . ')} }`,
);

/**
 * Wait until the instance answers a simple query again, while the dataset loads again.
 *
 * @param instance The instance.
 * @param timeout How long to wait, in milliseconds.
 * @returns The response that is not a `503`.
 */
const waitForReload = async (
  instance: Awaited<ReturnType<typeof startTestInstance>>,
  timeout = 5000,
) => {
  const start = performance.now();
  for (;;) {
    const response = await instance.fetch(`/query?query=${ask}`);
    if (response.status !== 503 || performance.now() - start > timeout) {
      return response;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

describe('trifid-handler-fetch worker restarts', () => {
  it('should reject an invalid query timeout', async () => {
    await rejects(
      handlerFetchTrifidPlugin(
        createPluginArgument({ config: { ...dataConfig, queryTimeout: 'soon' } }),
      ),
      { message: 'Invalid queryTimeout: soon (expected a number of milliseconds)' },
    );
  });

  it('should stop a query that times out, and answer the next queries', async () => {
    const { instance, messages } = await startInstance({ ...dataConfig, queryTimeout: 200 });
    await using _instance = instance;

    const start = performance.now();
    const response = await instance.fetch(`/query?query=${endlessQuery}`);
    strictEqual(response.status, 500);
    strictEqual(response.body, 'Query timed out after 0.2 seconds');
    ok(performance.now() - start < 5000);

    const next = await waitForReload(instance);
    strictEqual(next.status, 200);
    strictEqual(next.json<{ boolean: boolean }>().boolean, true);
    ok(
      messages.warn.includes('Restarting the worker, to stop a query: it timed out'),
      JSON.stringify(messages.warn),
    );
  });

  it('should answer with a 503 while the dataset loads again', async () => {
    const { instance } = await startInstance({ ...dataConfig, queryTimeout: 200 });
    await using _instance = instance;

    const endless = instance.fetch(`/query?query=${endlessQuery}`);
    // This query waits for the endless one, until the worker is replaced
    await new Promise((resolve) => setTimeout(resolve, 50));
    const queued = await instance.fetch(`/query?query=${ask}`);
    strictEqual((await endless).status, 500);

    strictEqual(queued.status, 503);
    strictEqual(queued.body, 'The query was cancelled: the dataset is being loaded again');
    ok(Number(queued.headers.get('retry-after')) >= 1, queued.headers.get('retry-after') ?? '');

    strictEqual((await waitForReload(instance)).status, 200);
  });

  for (const { delay, when } of [
    { delay: 200, when: 'once it has run for 1 second' },
    { delay: 1100, when: 'at once after it has run for 1 second' },
  ]) {
    it(`should stop a query when its client goes away, ${when}`, async () => {
      const { instance, messages } = await startInstance(dataConfig);
      await using _instance = instance;

      const start = performance.now();
      const controller = new AbortController();
      const endless = instance.fetch(`/query?query=${endlessQuery}`, {
        signal: controller.signal,
      });
      await new Promise((resolve) => setTimeout(resolve, delay));
      controller.abort();
      await rejects(endless, { name: 'AbortError' });

      await waitFor(() => messages.warn.length > 0);
      // A query is left to run for 1 second before it is stopped
      ok(performance.now() - start >= 950, String(performance.now() - start));
      deepStrictEqual(messages.warn, [
        'Restarting the worker, to stop a query: its client went away',
      ]);

      // Without stopping the query, the next queries would time out after 30 seconds
      const next = await waitForReload(instance);
      strictEqual(next.status, 200);
      deepStrictEqual(messages.error, []);
    });
  }

  it('should let a short query whose client goes away finish, without restarting the worker', async () => {
    const { instance, messages } = await startInstance(dataConfig);
    await using _instance = instance;

    const controller = new AbortController();
    const short = instance.fetch(`/query?query=${shortQuery}`, { signal: controller.signal });
    await new Promise((resolve) => setTimeout(resolve, 20));
    controller.abort();
    // The query is usually still running when its client goes away; on a fast
    // machine, it can be done already, and the worker must not restart either
    await short.catch(() => {});

    // This query waits for the abandoned one to finish
    const next = await instance.fetch(`/query?query=${ask}`);
    strictEqual(next.status, 200);
    strictEqual(next.json<{ boolean: boolean }>().boolean, true);
    deepStrictEqual(messages.warn, []);
    deepStrictEqual(messages.error, []);
  });

  it('should drop a waiting query whose client goes away, without restarting the worker', async () => {
    const { instance, messages } = await startInstance(dataConfig);
    await using _instance = instance;

    const slow = instance.fetch(`/query?query=${slowQuery}`);
    const controller = new AbortController();
    const waiting = instance.fetch(`/query?query=${ask}`, { signal: controller.signal });
    await new Promise((resolve) => setTimeout(resolve, 50));
    controller.abort();
    await rejects(waiting, { name: 'AbortError' });

    strictEqual((await slow).status, 200);
    strictEqual((await instance.fetch(`/query?query=${ask}`)).status, 200);
    deepStrictEqual(messages.warn, []);
  });

  it('should start a new worker when the worker stops unexpectedly', async () => {
    // Record the workers of this instance, recognized by their base IRI, to
    // stop one from the outside
    const baseIri = 'http://example.com/unexpected/';
    const workers = new Set<Worker>();
    const { postMessage } = Worker.prototype;
    Worker.prototype.postMessage = function (this: Worker, ...args) {
      if (args[0]?.data?.baseIri === baseIri) {
        workers.add(this);
      }
      return postMessage.apply(this, args);
    };
    let instance: Awaited<ReturnType<typeof startTestInstance>>;
    let messages: ReturnType<typeof createFakeLogger>['messages'];
    try {
      ({ instance, messages } = await startInstance({ ...dataConfig, baseIri }));
    } finally {
      Worker.prototype.postMessage = postMessage;
    }
    await using _instance = instance;

    strictEqual(workers.size, 1);
    await [...workers][0]!.terminate();

    const next = await waitForReload(instance);
    strictEqual(next.status, 200);
    ok(messages.error.includes('The worker stopped unexpectedly; starting a new one'));
  });

  it('should not load the dataset again in a loop when it cannot be loaded anymore', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'handler-fetch-'));
    try {
      const url = join(dir, 'data.ttl');
      await copyFile(dataPath, url);
      const { instance, messages } = await startInstance({
        ...dataConfig,
        url,
        queryTimeout: 200,
      });
      await using _instance = instance;

      await rm(url);
      strictEqual((await instance.fetch(`/query?query=${endlessQuery}`)).status, 500);

      const next = await waitForReload(instance);
      strictEqual(next.status, 500);
      strictEqual(next.body, 'Worker is not ready');
      ok(
        messages.error.includes('The dataset could not be loaded again: restart Trifid to load it'),
        JSON.stringify(messages.error),
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('should listen to the worker only once, whatever the number of queries', async () => {
    const warnings: Error[] = [];
    const onWarning = (warning: Error) => warnings.push(warning);
    process.on('warning', onWarning);
    try {
      const { instance } = await startInstance(dataConfig);
      await using _instance = instance;

      const responses = await Promise.all(
        Array.from({ length: 20 }, () => instance.fetch(`/query?query=${ask}`)),
      );

      deepStrictEqual(
        responses.map((response) => response.status),
        responses.map(() => 200),
      );
      // Let the warnings be emitted
      await new Promise((resolve) => setImmediate(resolve));
      deepStrictEqual(
        warnings.filter((warning) => warning.name === 'MaxListenersExceededWarning'),
        [],
      );
    } finally {
      process.off('warning', onWarning);
    }
  });
});

describe('trifid-handler-fetch data formats', () => {
  it('should load JSON-LD data', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'handler-fetch-'));
    try {
      const url = join(dir, 'data.jsonld');
      await writeFile(
        url,
        JSON.stringify({
          '@context': { ex: 'http://example.com/' },
          '@id': 'ex:alice',
          'ex:name': 'Alice',
        }),
      );
      const { instance } = await startInstance({ url, contentType: 'application/ld+json' });
      await using _instance = instance;

      const query = encodeURIComponent('ASK { <http://example.com/alice> ?p "Alice" }');
      const response = await instance.fetch(`/query?query=${query}`);

      strictEqual(response.json<{ boolean: boolean }>().boolean, true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('worker', () => {
  it('should refuse to run outside of a worker thread', async () => {
    await rejects(import('../lib/worker.ts'), {
      message: 'This module must be run as a worker thread',
    });
  });
});

describe('performOxigraphQuery', () => {
  it('should fail when the store does not give the expected results', async () => {
    const store = (results: unknown) =>
      ({ query: () => results }) as unknown as Parameters<typeof performOxigraphQuery>[0];

    await rejects(performOxigraphQuery(store('not quads'), 'CONSTRUCT WHERE { ?s ?p ?o }'), {
      message: 'Something went wrong while getting the query results (expected array).',
    });
    await rejects(performOxigraphQuery(store([]), 'SELECT * WHERE { ?s ?p ?o }'), {
      message: 'Something went wrong while getting the query results (expected string).',
    });
  });

  it('should give an empty document for a graph query without results', async () => {
    const store = { query: () => [] } as unknown as Parameters<typeof performOxigraphQuery>[0];

    deepStrictEqual(await performOxigraphQuery(store, 'DESCRIBE <http://example.com/none>'), {
      response: '',
      contentType: 'application/n-quads',
    });
  });
});
