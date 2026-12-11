/**
 * A SPARQL client for one endpoint, that runs ASK, SELECT and CONSTRUCT or
 * DESCRIBE queries, and rewrites their results.
 */

import { PassThrough, pipeline } from 'node:stream';

import replaceStream from 'string-replace-stream';
import ParsingClient from 'sparql-http-client/ParsingClient.js';
import SimpleClient from 'sparql-http-client/SimpleClient.js';

import type {
  AnyQueryResult,
  QueryOperation,
  QueryOptions,
  RewriteResponseOptions,
} from '../../types/index.ts';

/**
 * The ways a query can be sent to the endpoint.
 */
export const queryOperations: readonly QueryOperation[] = ['get', 'postUrlencoded', 'postDirect'];

/**
 * Check how a query is sent to the endpoint. The client calls the method of
 * that name, so any other value is rejected.
 *
 * @param value The value to check.
 * @param name What the value is, for the error message.
 * @returns The operation, or `undefined` if there is none.
 */
export const parseQueryOperation = (value: unknown, name: string): QueryOperation | undefined => {
  if (value === undefined) {
    return undefined;
  }
  if (!queryOperations.includes(value as QueryOperation)) {
    throw new TypeError(
      `${name} must be one of ${queryOperations.map((operation) => `\`${operation}\``).join(', ')}`,
    );
  }
  return value as QueryOperation;
};

export interface SPARQLClient {
  /** Supported clients. */
  clients: { parsing: ParsingClient; simple: SimpleClient };
  /** Query function. */
  query: (query: string, options?: QueryOptions) => Promise<AnyQueryResult>;
}

/**
 * Generate a SPARQL client.
 *
 * @param sparqlEndpoint The SPARQL endpoint URL.
 * @param options Options.
 * @returns The SPARQL client.
 */
export const generateClient = (sparqlEndpoint: string, options: QueryOptions): SPARQLClient => {
  // The operation of the endpoint, used when a query does not set one
  const defaultOperation = parseQueryOperation(
    options.operation,
    'The `operation` of the endpoint',
  );
  const clients = {
    parsing: new ParsingClient({ endpointUrl: sparqlEndpoint, ...options }),
    simple: new SimpleClient({ endpointUrl: sparqlEndpoint, ...options }),
  };

  /**
   * Get the clients to run one query. The clients do not take an abort signal
   * for each query, so a query with a signal gets its own clients, whose
   * `fetch` passes the signal on.
   *
   * @param signal The signal that aborts the query.
   * @returns The clients.
   */
  const getClients = (signal?: AbortSignal) => {
    if (!signal) {
      return clients;
    }

    const fetch = clients.simple.fetch;
    const fetchWithSignal: typeof fetch = (url, init) => fetch(url, { ...init, signal });
    return {
      parsing: new ParsingClient({
        endpointUrl: sparqlEndpoint,
        ...options,
        fetch: fetchWithSignal,
      }),
      simple: new SimpleClient({ endpointUrl: sparqlEndpoint, ...options, fetch: fetchWithSignal }),
    };
  };

  /**
   *
   * @param query The SPARQL query to use.
   * @param options Query options.
   * @returns The quad stream or boolean for ASK queries.
   */
  const query = async (query: string, options: QueryOptions = {}): Promise<AnyQueryResult> => {
    const isAsk = options && options.ask;
    const isSelect = options && options.select;
    const headers = (options && options.headers) || {};
    const rewriteResponse = (options && options.rewriteResponse) || [];
    const operation =
      parseQueryOperation(options.operation, 'The `operation` query option') ?? defaultOperation;
    const { parsing, simple } = getClients(options.signal);

    if (isAsk) {
      return await parsing.query.ask(query, { headers, operation });
    }

    if (isSelect) {
      const selectResults = await parsing.query.select(query, { headers, operation });
      const replacedSelectResults = selectResults.map((row) => {
        for (const key of Object.keys(row)) {
          const term = row[key];
          if (!term || typeof term.value !== 'string' || !term.value) {
            continue;
          }

          // Every occurrence is replaced, as in the CONSTRUCT responses, and
          // the replacement is used as it is, without `$` patterns
          let value: string = term.value;
          for (const { find, replace } of rewriteResponse) {
            value = value.replaceAll(find, () => replace);
          }
          // `term.value` is declared read-only on RDF/JS terms, but we
          // intentionally rewrite it in place here.
          (term as { value: string }).value = value;
        }
        return row;
      });
      return replacedSelectResults;
    }

    const result = await simple.query.construct(query, { headers, operation });
    if (!result.ok) {
      // The body is an error message, not RDF: give its start in the error
      const message = await result.text().then(
        (text) => text.trim().slice(0, 500),
        () => '',
      );
      throw new Error(
        `The SPARQL endpoint answered with ${result.status} ${result.statusText}${message ? `: ${message}` : ''}`,
      );
    }
    const contentType = result.headers.get('Content-Type') || 'application/n-triples';
    const body = result.body as unknown as NodeJS.ReadableStream;

    // Apply all replacements in sequence. `pipeline` passes an error of the
    // body (such as an aborted query) on to the returned stream, and destroying
    // the returned stream closes the body. The replacing streams are old-style
    // streams, which are not async iterable: the result is read through a
    // `PassThrough`, which is.
    const applyReplacements = (
      stream: NodeJS.ReadableStream,
      replacements: Array<RewriteResponseOptions>,
    ): NodeJS.ReadableStream => {
      if (replacements.length === 0) {
        return stream;
      }
      const streams = replacements.map((replacement) =>
        replaceStream(replacement.find, replacement.replace),
      );
      const output = new PassThrough();
      // Errors are given to the returned stream, there is nothing more to do here
      pipeline([stream, ...streams, output], () => {});
      return output;
    };

    return {
      response: applyReplacements(body, rewriteResponse),
      contentType,
    };
  };

  return {
    clients,
    query,
  };
};
