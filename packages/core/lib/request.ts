import type { FastifyReply, FastifyRequest } from 'fastify';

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

/**
 * The signal of each request, aborted when the client goes away.
 */
const requestSignals = new WeakMap<FastifyRequest, AbortSignal>();

/**
 * A signal that never aborts, for the requests that are not tracked.
 */
const neverAborted = new AbortController().signal;

/**
 * Track a request, so that `getRequestSignal` can give its signal. It is called
 * for each request by an `onRequest` hook of the server.
 *
 * @param request The request.
 * @param reply The reply.
 */
export const trackRequestSignal = (request: FastifyRequest, reply: FastifyReply): void => {
  const controller = new AbortController();
  const response = reply.raw;
  response.once('close', () => {
    // The response closes when it is complete, or when the connection closes before
    if (!response.writableFinished) {
      controller.abort();
    }
  });
  requestSignals.set(request, controller.signal);
};

/**
 * Get a signal that aborts when the client goes away before the response is
 * complete. Give it to `query`, so that the endpoint stops running a query
 * whose result nobody will read.
 *
 * Use it instead of `request.signal`: Fastify aborts that one when the request
 * stream closes, which happens as soon as the body of a `POST` request has
 * been read, while the client is still waiting for the response.
 *
 * @param request The request.
 * @returns The signal, which never aborts for a request that the server did not track.
 */
export const getRequestSignal = (request: FastifyRequest): AbortSignal =>
  requestSignals.get(request) ?? neverAborted;
