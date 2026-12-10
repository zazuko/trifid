import type { ConfigRecord, TrifidPluginArgument } from 'trifid-core';

// Reference the worker with the extension matching how this module runs:
// `.ts` when executed from source (type-stripping), `.js` from the build.
const workerExtension = import.meta.url.endsWith('.ts') ? '.ts' : '.js';

/**
 * Configuration of a single proxied endpoint, in `endpoints`.
 */
export interface EndpointConfig {
  url?: string;
  username?: string;
  password?: string;
  headers?: Record<string, string>;
  datasetBaseUrl?: string;
  rewrite?: boolean | string;
  allowRewriteToggle?: boolean;
}

/**
 * The options of the plugin, with their default values.
 */
export interface SparqlProxyOptions {
  /** The URL of the default endpoint, when `endpoints` does not configure it. */
  endpointUrl: string;
  username: string;
  password: string;
  /** Additional headers to send to the SPARQL endpoint. */
  headers: Record<string, string>;
  endpoints: Record<string, EndpointConfig>;
  datasetBaseUrl: string;
  /** Allow the user to toggle the rewriting using the `rewrite` query parameter. */
  allowRewriteToggle: boolean;
  /** Rewrite by default. */
  rewrite: boolean | string;
  /** Allow rewriting the query. */
  rewriteQuery: boolean;
  /** Allow rewriting the results. */
  rewriteResults: boolean;
  /** Accept headers to use, by value of the `format` query parameter. */
  formats: Record<string, string>;
  /** Log level for the queries. */
  queryLogLevel: string;
  serviceDescriptionWorkerUrl: URL;
  /** Maximum time to wait for the service description, in milliseconds. */
  serviceDescriptionTimeout: number;
  /**
   * Override the accept header of the service description request; by
   * default, it is negotiated using the formats `@zazuko/env-node` can parse.
   */
  serviceDescriptionFormat: string | undefined;
}

/**
 * Get the options of the plugin: the configuration, over the default values.
 *
 * The default values are created for each call, so that an instance never
 * shares (and changes) the objects of another one.
 *
 * @param config The configuration of the plugin.
 * @returns The options.
 */
export const getOptions = (config: ConfigRecord): SparqlProxyOptions => ({
  endpointUrl: '',
  username: '',
  password: '',
  headers: {},
  endpoints: {},
  datasetBaseUrl: '',
  allowRewriteToggle: true,
  rewrite: false,
  rewriteQuery: true,
  rewriteResults: true,
  formats: {},
  queryLogLevel: 'debug',
  serviceDescriptionWorkerUrl: new URL(
    `./serviceDescriptionWorker${workerExtension}`,
    import.meta.url,
  ),
  serviceDescriptionTimeout: 5000,
  serviceDescriptionFormat: undefined,
  ...(config as Partial<SparqlProxyOptions>),
});

/**
 * Create the function that logs the queries, at the configured level.
 *
 * @param logger The logger of the plugin.
 * @param level The level to log the queries at.
 * @returns The function that logs a query.
 * @throws If the level is not a level of the logger.
 */
export const createQueryLogger = (
  logger: TrifidPluginArgument['logger'],
  level: string,
): ((message: string) => void) => {
  const logFn = (logger as unknown as Record<string, unknown>)[level];
  if (typeof logFn !== 'function') {
    throw Error(`Invalid queryLogLevel: ${level}`);
  }
  return (message) => logFn.call(logger, message);
};
