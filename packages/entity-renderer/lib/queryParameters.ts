/**
 * Read the query parameters of a request.
 */

/**
 * Get the value of a query parameter.
 *
 * A parameter that is repeated in the query string (`?lang=en&lang=fr`) is
 * parsed as an array: its first value is used, so that it is not handled as a
 * string, which would fail.
 *
 * @param query The parsed query string of the request.
 * @param name The name of the parameter.
 * @returns The value of the parameter, or `undefined` if it is not given.
 */
export const getQueryParameter = (query: unknown, name: string): string | undefined => {
  if (!query || typeof query !== 'object' || !Object.hasOwn(query, name)) {
    return undefined;
  }
  const value: unknown = (query as Record<string, unknown>)[name];
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === 'string' ? first : undefined;
};
