/**
 * The query parameters understood by the proxy.
 */
export interface ProxyQueryParameters {
  query?: string;
  rewrite?: string;
  format?: string;
  endpoint?: string;
}

/**
 * Read the query parameters understood by the proxy from the parsed query
 * string of a request.
 *
 * A parameter that is repeated in the query string (`?endpoint=a&endpoint=b`)
 * is parsed as an array: its first value is used, so that it is not handled as
 * a string, which would fail or join the values.
 *
 * @param query The parsed query string.
 * @returns The query parameters, as strings.
 */
export const readQueryParameters = (query: unknown): ProxyQueryParameters => {
  const parameters: ProxyQueryParameters = {};
  if (!query || typeof query !== 'object') {
    return parameters;
  }
  for (const name of ['query', 'rewrite', 'format', 'endpoint'] as const) {
    if (!Object.hasOwn(query, name)) {
      continue;
    }
    const value: unknown = (query as Record<string, unknown>)[name];
    const first = Array.isArray(value) ? value[0] : value;
    if (typeof first === 'string') {
      parameters[name] = first;
    }
  }
  return parameters;
};

/**
 * Read the SPARQL query of a request: from the `query` query parameter for a
 * GET request, and from the body for a POST request (a raw query, or the
 * `query` field of a form).
 *
 * @param method The HTTP method.
 * @param parameters The query parameters.
 * @param body The parsed body.
 * @returns The query, or `undefined` if the method is not supported.
 */
export const getQuery = (
  method: string,
  parameters: ProxyQueryParameters,
  body: unknown,
): string | undefined => {
  switch (method) {
    case 'GET':
      return parameters.query || '';
    case 'POST': {
      if (typeof body === 'string') {
        return body;
      }
      const query: unknown = (body as { query?: unknown } | null | undefined)?.query;
      if (!query) {
        return '';
      }
      return typeof query === 'string' ? query : JSON.stringify(query);
    }
    default:
      return undefined;
  }
};
