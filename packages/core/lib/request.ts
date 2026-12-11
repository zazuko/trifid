import type { FastifyReply, FastifyRequest } from 'fastify';

/**
 * A host as it can appear in a URL: a DNS name or an IPv4 address, or an IPv6
 * address in brackets, with an optional port.
 */
const hostPattern = /^(?:[a-z0-9_-]+(?:\.[a-z0-9_-]+)*\.?|\[[0-9a-f:.]+\])(?::\d{1,5})?$/i;

/**
 * Check that a host can be used in a URL.
 *
 * @param host The host, with an optional port.
 * @returns The host, if it is valid.
 */
const validHost = (host: unknown): string | undefined => {
  if (typeof host !== 'string' || host.length > 261 || !hostPattern.test(host)) {
    return undefined;
  }
  if (!URL.canParse(`http://${host}/`)) {
    return undefined;
  }
  return host;
};

/**
 * Get the address and the port of the socket the request came in on.
 *
 * @param request The request.
 * @returns The host, with the port, or `undefined` if the socket does not tell.
 */
const getSocketHost = (request: FastifyRequest): string | undefined => {
  const { localAddress, localPort } = request.raw.socket ?? {};
  if (!localAddress || !localPort) {
    return undefined;
  }
  const address = localAddress.includes(':') ? `[${localAddress}]` : localAddress;
  return validHost(`${address}:${localPort}`);
};

/**
 * Get the full URL of a request, as the client sent it: protocol, host, port
 * (when the `Host` header has one), path and query string.
 *
 * Behind a proxy, with the `trustProxy` server option, the protocol and the
 * host come from the `X-Forwarded-Proto` and `X-Forwarded-Host` headers.
 *
 * As these headers come from the client, they are checked: the protocol must
 * be `http` or `https`, and the host a DNS name, an IPv4 address or an IPv6
 * address in brackets, with an optional port. Otherwise, the protocol of the
 * connection is used, and the `Host` header, or else the address the server
 * listens on.
 *
 * @param request The request.
 * @returns The full URL of the request (`https://example.com:8080/path?query`).
 */
export const getRequestUrl = (request: FastifyRequest): string => {
  const requestedProtocol = `${request.protocol ?? ''}`.toLowerCase();
  const protocol =
    requestedProtocol === 'http' || requestedProtocol === 'https'
      ? requestedProtocol
      : request.raw.socket && 'encrypted' in request.raw.socket && request.raw.socket.encrypted
        ? 'https'
        : 'http';

  const host =
    validHost(request.host) ??
    validHost(request.headers.host) ??
    getSocketHost(request) ??
    'localhost';

  // The path always starts with a slash, so that it cannot change the host
  const path = request.url.startsWith('/') ? request.url : `/${request.url}`;

  const url = `${protocol}://${host}${path}`;
  if (!URL.canParse(url)) {
    return `${protocol}://${host}/`;
  }
  return url;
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
