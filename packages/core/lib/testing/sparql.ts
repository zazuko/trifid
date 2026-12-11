import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

import type { IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * A request received by a fake SPARQL endpoint.
 */
export interface FakeSparqlRequest {
  /** The HTTP method. */
  method: string;
  /** The request headers. */
  headers: IncomingHttpHeaders;
  /** The SPARQL query, from the query string, a form body or a `application/sparql-query` body. */
  query: string;
  /** The raw request body. */
  body: string;
  /**
   * Aborted when the client closes the connection before the response is
   * complete, for example because it aborted the query. A handler can wait
   * for it to simulate a query that never ends.
   */
  signal: AbortSignal;
}

/**
 * The response of a fake SPARQL endpoint.
 */
export interface FakeSparqlResponse {
  /** The status code, `200` by default. */
  status?: number;
  /** The content type, `text/plain` by default. */
  contentType?: string;
  /**
   * The body. With an array, each item is written separately, with a short
   * pause in between, to simulate an endpoint that streams its response.
   */
  body?: string | Buffer | Array<string | Buffer>;
}

/**
 * Compute the response of a fake SPARQL endpoint.
 */
export type FakeSparqlHandler = (
  request: FakeSparqlRequest,
) => FakeSparqlResponse | Promise<FakeSparqlResponse>;

/**
 * A local HTTP server that acts as a SPARQL endpoint.
 */
export interface FakeSparqlEndpoint extends AsyncDisposable {
  /** The URL of the endpoint (`http://127.0.0.1:41234/query`). */
  url: string;
  /** The requests received so far. */
  requests: FakeSparqlRequest[];
  /**
   * The errors thrown by the handler so far. The endpoint then answers with a
   * `500` response, whose body does not include the error.
   */
  errors: unknown[];
  /** Change how the endpoint responds. */
  respond: (handler: FakeSparqlHandler) => void;
  /** Forget the received requests and the errors. */
  reset: () => void;
  /** Stop the endpoint; calling it again does nothing. */
  close: () => Promise<void>;
}

/**
 * Read the SPARQL query of a request.
 *
 * @param url The request URL.
 * @param contentType The content type of the request.
 * @param body The request body.
 * @returns The query, or an empty string.
 */
const readQuery = (url: URL, contentType: string | undefined, body: string): string => {
  if (contentType?.startsWith('application/sparql-query')) {
    return body;
  }
  if (contentType?.startsWith('application/x-www-form-urlencoded')) {
    return new URLSearchParams(body).get('query') ?? '';
  }
  return url.searchParams.get('query') ?? '';
};

/**
 * Start a local HTTP server that acts as a SPARQL endpoint, and records the
 * requests it receives.
 *
 * @param handler How the endpoint responds; by default, with an empty `200` response.
 * @returns The started endpoint.
 */
export const startFakeSparqlEndpoint = async (
  handler: FakeSparqlHandler = () => ({}),
): Promise<FakeSparqlEndpoint> => {
  let currentHandler = handler;
  const requests: FakeSparqlRequest[] = [];
  const errors: unknown[] = [];

  const server = createServer(async (req, res) => {
    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) {
        controller.abort();
      }
    });

    try {
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        chunks.push(chunk as Buffer);
      }
      const body = Buffer.concat(chunks).toString('utf8');
      const request: FakeSparqlRequest = {
        method: req.method ?? 'GET',
        headers: req.headers,
        query: readQuery(
          new URL(req.url ?? '/', 'http://localhost'),
          req.headers['content-type'],
          body,
        ),
        body,
        signal: controller.signal,
      };
      requests.push(request);

      const response = await currentHandler(request);
      res.writeHead(response.status ?? 200, {
        'content-type': response.contentType ?? 'text/plain',
      });
      const parts = Array.isArray(response.body) ? response.body : [response.body ?? ''];
      for (const [index, part] of parts.entries()) {
        if (index > 0) {
          await sleep(10);
        }
        if (controller.signal.aborted) {
          return;
        }
        res.write(part);
      }
      res.end();
    } catch (error) {
      errors.push(error);
      if (res.headersSent) {
        res.destroy();
      } else {
        res.writeHead(500, { 'content-type': 'text/plain' });
        res.end('The handler of the fake SPARQL endpoint failed');
      }
    }
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  let closed: Promise<void> | undefined;
  const close = () => {
    closed ??= new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
      server.closeAllConnections();
    });
    return closed;
  };

  return {
    url: `http://127.0.0.1:${port}/query`,
    requests,
    errors,
    respond: (newHandler) => {
      currentHandler = newHandler;
    },
    reset: () => {
      requests.length = 0;
      errors.length = 0;
    },
    close,
    [Symbol.asyncDispose]: close,
  };
};
