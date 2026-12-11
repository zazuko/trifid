import { deepStrictEqual, ok, rejects, strictEqual } from 'node:assert';
import { EventEmitter } from 'node:events';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

import {
  assertRejection,
  createFakeLogger,
  createPluginArgument,
  startFakeSparqlEndpoint,
  startTestInstance,
} from 'trifid-core/test';

import handlerFetchTrifidPlugin from '../index.ts';
import { performOxigraphQuery } from '../lib/query.ts';
import { waitForVariableToBeTrue } from '../lib/utils.ts';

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

describe('waitForVariableToBeTrue', () => {
  it('should resolve once the value is truthy', async () => {
    let value = false;
    setTimeout(() => {
      value = true;
    }, 20);

    await waitForVariableToBeTrue(() => value, 1000, 5);

    strictEqual(value, true);
  });

  it('should reject with the given message after the timeout', async () => {
    await rejects(
      waitForVariableToBeTrue(() => false, 30, 5, 'Still false'),
      {
        message: 'Still false',
      },
    );
    await rejects(
      waitForVariableToBeTrue(() => false, 30, 5),
      { message: 'Reached Timeout' },
    );
  });
});
