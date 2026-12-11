/**
 * Tell the failures of the SPARQL endpoint apart from the other errors, so that
 * they are answered with a `502 Bad Gateway`, and not with a `404 Not Found`
 * that a cache could keep for a resource that exists.
 */

/**
 * The SPARQL endpoint failed: a query was rejected, or its response could not
 * be read.
 */
export class EndpointError extends Error {
  /**
   * @param cause The error of the query or of its response.
   */
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'EndpointError';
  }
}

/**
 * Wait for work that depends on the endpoint, and turn its failure into an
 * {@link EndpointError}.
 *
 * @param work The query, or the reading of its response.
 * @returns What the work gives.
 */
export const fromEndpoint = async <T>(work: Promise<T>): Promise<T> => {
  try {
    return await work;
  } catch (error) {
    throw new EndpointError(error);
  }
};
