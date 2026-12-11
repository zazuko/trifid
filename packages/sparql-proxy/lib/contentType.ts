/**
 * The media types of the endpoint responses that are passed on as they are:
 * SPARQL results, RDF serializations and plain text.
 */
const allowedTypes = new Set([
  // SPARQL results
  'application/sparql-results+json',
  'application/sparql-results+xml',
  'application/json',
  'text/csv',
  'text/tab-separated-values',
  // RDF serializations
  'application/ld+json',
  'application/n-quads',
  'application/n-triples',
  'application/rdf+xml',
  'application/trig',
  'text/n3',
  'text/turtle',
  // Plain text, such as error messages
  'text/plain',
]);

/**
 * The media type used for any other response of the endpoint.
 */
const fallbackType = 'text/plain';

/**
 * A `charset` parameter, as it can appear in a `Content-Type` header.
 */
const charsetPattern = /^charset=(?:"[\w.:-]+"|[\w.:-]+)$/i;

/**
 * Get the `Content-Type` of a proxied response, from the one of the endpoint.
 *
 * The type of a SPARQL result, of an RDF serialization or of plain text is
 * kept. Any other type, such as `text/html`, becomes `text/plain`, so that a
 * browser never runs a page that the endpoint sent from the origin of the
 * instance. The `charset` parameter is kept.
 *
 * @param contentType The `Content-Type` header of the endpoint response.
 * @returns The `Content-Type` header of the proxied response.
 */
export const getProxyContentType = (contentType: string | null | undefined): string => {
  const [essence = '', ...parameters] = (contentType ?? '').split(';');
  const type = essence.trim().toLowerCase();
  const charset = parameters
    .map((parameter) => parameter.trim())
    .find((parameter) => charsetPattern.test(parameter));

  return `${allowedTypes.has(type) ? type : fallbackType}${charset ? `; ${charset}` : ''}`;
};
