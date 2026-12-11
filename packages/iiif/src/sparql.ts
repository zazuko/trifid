/**
 * Run the queries of the plugin, against an endpoint of Trifid or against the
 * endpoint of the `endpointUrl` option.
 */

import { Readable } from 'node:stream';

import SimpleClient from 'sparql-http-client/SimpleClient.js';

import type { QueryOperation, TrifidQuery } from 'trifid-core';

/**
 * The formats asked for the `CONSTRUCT` and `DESCRIBE` queries: a graph is
 * enough, and all common endpoints can return N-Triples, or Turtle.
 */
export const GRAPH_ACCEPT_HEADER = 'application/n-triples, text/turtle;q=0.9';

/**
 * The queries are sent with `POST`: the `DESCRIBE` query lists all the
 * resources of the manifest, which can be too long for a URL.
 */
const OPERATION: QueryOperation = 'postUrlencoded';

/**
 * The answer to a `CONSTRUCT` or `DESCRIBE` query.
 */
export interface GraphResponse {
  /** The body. */
  response: NodeJS.ReadableStream;
  /** Its content type. */
  contentType: string;
}

/**
 * Run the queries of one request.
 */
export interface SparqlRunner {
  /** Run an `ASK` query. */
  ask: (query: string) => Promise<boolean>;
  /** Run a `CONSTRUCT` or `DESCRIBE` query. */
  graph: (query: string) => Promise<GraphResponse>;
}

/**
 * Run the queries against an endpoint configured in Trifid (`globals.endpoints`).
 *
 * @param query The query function of Trifid.
 * @param endpoint The name of the endpoint.
 * @param signal The signal that aborts the queries.
 * @returns The runner.
 */
export const trifidRunner = (
  query: TrifidQuery,
  endpoint: string,
  signal?: AbortSignal,
): SparqlRunner => ({
  ask: (askQuery) => query(askQuery, { ask: true, endpoint, operation: OPERATION, signal }),
  graph: (graphQuery) =>
    query(graphQuery, {
      endpoint,
      operation: OPERATION,
      headers: { accept: GRAPH_ACCEPT_HEADER },
      signal,
    }),
});

/**
 * The options of an endpoint given by URL.
 */
export interface EndpointOptions {
  /** The URL of the endpoint. */
  endpointUrl: string;
  /** The user, for basic authentication. */
  user?: string;
  /** The password, for basic authentication. */
  password?: string;
}

/**
 * Run the queries against an endpoint given by URL.
 *
 * @param options The endpoint.
 * @param signal The signal that aborts the queries.
 * @returns The runner.
 */
export const urlRunner = (options: EndpointOptions, signal?: AbortSignal): SparqlRunner => {
  const client = new SimpleClient({
    ...options,
    // The client takes no signal for each query: its `fetch` passes it on
    fetch: (url, init) => fetch(url, { ...init, signal }),
  });

  /**
   * Fail on an error of the endpoint.
   *
   * @param response The response of the endpoint.
   * @returns The response.
   */
  const checkResponse = async (response: Response): Promise<Response> => {
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`The SPARQL endpoint returned HTTP ${response.status}`);
    }
    return response;
  };

  return {
    ask: async (askQuery) => {
      const response = await checkResponse(
        await client.query.ask(askQuery, { operation: OPERATION }),
      );
      const { boolean } = (await response.json()) as { boolean?: unknown };
      return boolean === true;
    },
    graph: async (graphQuery) => {
      const response = await checkResponse(
        await client.query.construct(graphQuery, {
          operation: OPERATION,
          headers: { accept: GRAPH_ACCEPT_HEADER },
        }),
      );
      return {
        response: response.body ? Readable.fromWeb(response.body as never) : Readable.from([]),
        contentType: response.headers.get('content-type') ?? 'application/n-triples',
      };
    },
  };
};
