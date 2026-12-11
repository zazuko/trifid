/**
 * The `query` function given to the plugins, that runs a query against one of
 * the configured endpoints.
 */

import type { Logger } from 'pino';

import type {
  AnyQueryResult,
  QueryOperation,
  TrifidQuery,
  TrifidQueryOptions,
} from '../../types/index.ts';
import { generateClient, parseQueryOperation } from './client.ts';
import type { SPARQLClient } from './client.ts';

export interface SPARQLEndpointConfig {
  /** SPARQL endpoint URL. */
  url: string;
  /** How the queries are sent to the endpoint, unless a query sets it: `get` by default. */
  operation?: QueryOperation;
}

/**
 * Create a SPARQL query function that can be used inside Trifid plugins.
 *
 * @param logger Logger instance.
 * @param configuredEndpoints Configured endpoints.
 * @param getInstanceUrl Get the URL of the instance (including its subpath), used to resolve
 *   relative endpoint URLs. It is called for each query, so that it can return the port the
 *   instance actually listens on.
 * @returns Query function.
 */
export const initQuery = (
  logger: Logger,
  configuredEndpoints: Record<string, SPARQLEndpointConfig> = {},
  getInstanceUrl: () => string | undefined = () => undefined,
): {
  query: (pluginLogger: Logger) => TrifidQuery;
} => {
  for (const [name, options] of Object.entries(configuredEndpoints)) {
    if (typeof options?.url !== 'string') {
      throw new Error(`The SPARQL endpoint '${name}' has no URL configured`);
    }
    // Checked now, so that a wrong value stops the instance from starting
    parseQueryOperation(options.operation, `The \`operation\` of the SPARQL endpoint '${name}'`);
    logger.debug(`Configured following SPARQL endpoint: ${name}`);
  }

  // One client per endpoint and resolved URL
  const clients = new Map<string, SPARQLClient>();

  /**
   * Get the client of a configured endpoint.
   *
   * @param name The name of the endpoint.
   * @returns The client, or `undefined` if the endpoint is not configured.
   */
  const getClient = (name: string): SPARQLClient | undefined => {
    const options = configuredEndpoints[name];
    if (!options) {
      return undefined;
    }

    const { url: endpointUrl, ...otherOptions } = options;
    // A root-relative endpoint URL (e.g. `/query`) points at a route of this
    // very Trifid instance, which lives under the configured subpath, so it
    // is resolved against the instance base rather than the host root.
    // Absolute URLs are unaffected, and with the default subpath (`/`) this
    // resolves exactly as before.
    const relativeEndpointUrl = endpointUrl.startsWith('/') ? endpointUrl.slice(1) : endpointUrl;
    const url = new URL(relativeEndpointUrl, getInstanceUrl()).toString();

    const key = `${name}\n${url}`;
    let client = clients.get(key);
    if (!client) {
      client = generateClient(url, otherOptions);
      clients.set(key, client);
    }
    return client;
  };

  /**
   * Execute a SPARQL query.
   *
   * @param pluginLogger Plugin logger instance.
   * @returns Query result.
   */
  const query = (pluginLogger: Logger): TrifidQuery =>
    // The overloads of `TrifidQuery` only narrow the result type, depending on
    // the `ask` and `select` options, as the client does
    (async (query: string, options: TrifidQueryOptions = {}): Promise<AnyQueryResult> => {
      pluginLogger.debug(`SPARQL query: \n${query}`);

      const { endpoint: configuredEndpoint, ...otherOptions } = options;

      const endpoint = configuredEndpoint || 'default';
      const client = getClient(endpoint);
      if (!client) {
        throw new Error(`Unknown SPARQL endpoint: ${endpoint}`);
      }

      return await client.query(query, otherOptions);
    }) as TrifidQuery;

  return {
    query,
  };
};
