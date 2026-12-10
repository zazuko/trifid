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
