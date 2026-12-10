import { sparqlGetRewriteConfiguration } from 'trifid-core';

import type { EndpointConfig, SparqlProxyOptions } from './config.ts';
import { authBasicHeader, isValidUrl, objectLength } from './utils.ts';

export const DEFAULT_ENDPOINT_NAME = 'default';

/**
 * The rewriting configuration of an endpoint.
 */
export type RewriteConfiguration = ReturnType<typeof sparqlGetRewriteConfiguration>;

/**
 * A proxied endpoint, ready to be queried.
 */
export interface Endpoint {
  /** The URL of the endpoint. */
  url: string;
  /** The headers to send, including the `Authorization` header if there are credentials. */
  headers: Record<string, string>;
  datasetBaseUrl: string;
  allowRewriteToggle: boolean;
  /** The configured `rewrite` value. */
  rewriteConfigValue: boolean | string;
  /** The rewriting configuration, for the configured `rewrite` value. */
  rewriteConfig: RewriteConfiguration;
}

/**
 * Create an endpoint from its configuration.
 *
 * @param config The configuration of the endpoint.
 * @param options The options of the plugin, used by default for the rewriting.
 * @param subpath The subpath the instance is served under.
 * @returns The endpoint.
 */
const createEndpoint = (
  config: EndpointConfig & { url: string },
  options: SparqlProxyOptions,
  subpath: string,
): Endpoint => {
  const headers = { ...config.headers };
  if (config.username && config.password) {
    headers.Authorization = authBasicHeader(config.username, config.password);
  }

  const datasetBaseUrl = config.datasetBaseUrl || options.datasetBaseUrl;
  const rewriteConfigValue = config.rewrite ?? options.rewrite;

  return {
    url: config.url,
    headers,
    datasetBaseUrl,
    allowRewriteToggle: config.allowRewriteToggle ?? options.allowRewriteToggle,
    rewriteConfigValue,
    rewriteConfig: sparqlGetRewriteConfiguration(rewriteConfigValue, datasetBaseUrl, subpath),
  };
};

/**
 * Create the endpoints from the options, by name: the `default` one first.
 *
 * The connection to the default endpoint (URL, credentials and headers) comes
 * from `endpoints.default` when its URL is absolute, and from the top-level
 * options otherwise (for example when it is `/query`).
 *
 * @param options The options of the plugin.
 * @param subpath The subpath the instance is served under.
 * @returns The endpoints.
 * @throws If an endpoint is missing, or has no URL.
 */
export const createEndpoints = (
  options: SparqlProxyOptions,
  subpath: string,
): Map<string, Endpoint> => {
  const configured = options.endpoints;
  const hasEndpoints = objectLength(configured) > 0;
  if (hasEndpoints && !Object.hasOwn(configured, DEFAULT_ENDPOINT_NAME)) {
    throw Error('Missing default endpoint in the endpoints configuration');
  }

  const defaultConfig: EndpointConfig = (hasEndpoints && configured[DEFAULT_ENDPOINT_NAME]) || {};
  const connection = isValidUrl(defaultConfig.url)
    ? {
        url: defaultConfig.url || '',
        username: defaultConfig.username,
        password: defaultConfig.password,
        headers: defaultConfig.headers,
      }
    : {
        url: options.endpointUrl,
        username: options.username,
        password: options.password,
        headers: options.headers,
      };
  if (!connection.url) {
    throw Error(
      hasEndpoints
        ? `Missing endpoints.${DEFAULT_ENDPOINT_NAME}.url parameter`
        : 'Missing endpointUrl parameter',
    );
  }

  const endpoints = new Map<string, Endpoint>();
  endpoints.set(
    DEFAULT_ENDPOINT_NAME,
    createEndpoint({ ...defaultConfig, ...connection }, options, subpath),
  );

  if (hasEndpoints) {
    for (const [name, config] of Object.entries(configured)) {
      if (name === DEFAULT_ENDPOINT_NAME) {
        continue;
      }
      if (!config.url) {
        throw Error(`Missing endpoints.${name}.url parameter`);
      }
      endpoints.set(name, createEndpoint({ ...config, url: config.url }, options, subpath));
    }
  }

  return endpoints;
};

/**
 * Remove the characters that cannot be part of an endpoint name.
 *
 * @param name The endpoint name, as given by the user.
 * @returns The sanitized endpoint name.
 */
export const sanitizeEndpointName = (name: string): string => name.replace(/[^a-z0-9-]/gi, '');

/**
 * Select the endpoint to query.
 *
 * - An endpoint requested with the `endpoint` query parameter must exist.
 * - Otherwise, the endpoint saved in the cookie is used, if it still exists.
 * - Otherwise, the default endpoint is used.
 *
 * @param endpoints The endpoints, by name.
 * @param requested The value of the `endpoint` query parameter.
 * @param saved The value of the `endpointName` cookie.
 * @returns The name of the endpoint, or `undefined` if the requested endpoint does not exist.
 */
export const selectEndpointName = (
  endpoints: Map<string, Endpoint>,
  requested: string | undefined,
  saved: string | undefined,
): string | undefined => {
  if (requested) {
    const name = sanitizeEndpointName(requested);
    return endpoints.has(name) ? name : undefined;
  }
  if (saved) {
    const name = sanitizeEndpointName(saved);
    if (endpoints.has(name)) {
      return name;
    }
  }
  return DEFAULT_ENDPOINT_NAME;
};

/**
 * Decide what to do with the `endpointName` cookie: it remembers the selected
 * endpoint, unless it is the default one.
 *
 * @param saved The current value of the cookie.
 * @param endpointName The selected endpoint.
 * @returns `set` to save the endpoint, `clear` to remove the cookie, or `keep`.
 */
export const getEndpointCookieAction = (
  saved: string | undefined,
  endpointName: string,
): 'set' | 'clear' | 'keep' => {
  if (endpointName !== DEFAULT_ENDPOINT_NAME) {
    return saved === endpointName ? 'keep' : 'set';
  }
  return saved === undefined ? 'keep' : 'clear';
};

/**
 * Get the rewriting configuration of a request, which can turn the rewriting
 * on or off with the `rewrite` query parameter, if the endpoint allows it.
 *
 * @param endpoint The selected endpoint.
 * @param rewriteParameter The value of the `rewrite` query parameter.
 * @param subpath The subpath the instance is served under.
 * @returns The rewriting configuration, or `undefined` if the rewriting is
 *   turned on but the endpoint has no `datasetBaseUrl`.
 */
export const getRequestRewriteConfiguration = (
  endpoint: Endpoint,
  rewriteParameter: unknown,
  subpath: string,
): RewriteConfiguration | undefined => {
  if (!endpoint.allowRewriteToggle) {
    return endpoint.rewriteConfig;
  }
  if (`${rewriteParameter}` === 'false') {
    return sparqlGetRewriteConfiguration(false, endpoint.datasetBaseUrl, subpath);
  }
  if (`${rewriteParameter}` === 'true') {
    // Rewriting needs to know the domain used by the data
    if (!endpoint.datasetBaseUrl) {
      return undefined;
    }
    return sparqlGetRewriteConfiguration(true, endpoint.datasetBaseUrl, subpath);
  }
  return endpoint.rewriteConfig;
};
