import type { FastifyRequest } from 'fastify';

/**
 * Get the full URL of a request, as the client sent it: protocol, host, port
 * (when the `Host` header has one), path and query string.
 *
 * Behind a proxy, with the `trustProxy` server option, the protocol and the
 * host come from the `X-Forwarded-Proto` and `X-Forwarded-Host` headers.
 *
 * @param request The request.
 * @returns The full URL of the request (`https://example.com:8080/path?query`).
 */
export const getRequestUrl = (request: FastifyRequest): string => {
  const port = request.port ? `:${request.port}` : '';
  return `${request.protocol}://${request.hostname}${port}${request.url}`;
};
