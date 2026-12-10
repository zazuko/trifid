/**
 * A SPARQL client for one endpoint, that runs ASK, SELECT and CONSTRUCT or
 * DESCRIBE queries, and rewrites their results.
 */

import replaceStream from 'string-replace-stream';
import ParsingClient from 'sparql-http-client/ParsingClient.js';
import SimpleClient from 'sparql-http-client/SimpleClient.js';

import type { AnyQueryResult, QueryOptions, RewriteResponseOptions } from '../../types/index.ts';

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
  const clients = {
    parsing: new ParsingClient({ endpointUrl: sparqlEndpoint, ...options }),
    simple: new SimpleClient({ endpointUrl: sparqlEndpoint, ...options }),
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

    if (isAsk) {
      return await clients.parsing.query.ask(query, { headers });
    }

    if (isSelect) {
      const selectResults = await clients.parsing.query.select(query, { headers });
      const replacedSelectResults = selectResults.map((row) => {
        for (const key of Object.keys(row)) {
          const term = row[key];
          if (!term || typeof term.value !== 'string' || !term.value) {
            continue;
          }

          let value: string = term.value;
          for (const replacement of rewriteResponse) {
            value = value.replace(replacement.find, replacement.replace);
          }
          // `term.value` is declared read-only on RDF/JS terms, but we
          // intentionally rewrite it in place here.
          (term as { value: string }).value = value;
        }
        return row;
      });
      return replacedSelectResults;
    }

    const result = await clients.simple.query.construct(query, { headers });
    const contentType = result.headers.get('Content-Type') || 'application/n-triples';
    const body = result.body as unknown as NodeJS.ReadableStream;

    // Function to apply all replacements in sequence
    const applyReplacements = (
      stream: NodeJS.ReadableStream,
      replacements: Array<RewriteResponseOptions>,
    ): NodeJS.ReadableStream => {
      let pipeline = stream;
      for (const replacement of replacements) {
        pipeline = pipeline.pipe(replaceStream(replacement.find, replacement.replace));
      }
      return pipeline;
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
