import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';

/**
 * A response whose body has already been read.
 */
export interface TestResponse {
  /** The HTTP status code. */
  status: number;
  /** The response headers. */
  headers: Headers;
  /** The media type of the response, lower case and without its parameters (`text/html`). */
  contentType: string | undefined;
  /** The `Set-Cookie` headers of the response, one per cookie. */
  setCookies: string[];
  /** The response body. */
  body: string;
  /** The final URL, after the redirects that were followed. */
  url: string;
  /** Whether a redirect was followed. */
  redirected: boolean;
  /** Parse the body as JSON. */
  json: <T = unknown>() => T;
}

/**
 * The options of a test request: the options of `fetch`, and the `Host`
 * header to send.
 */
export interface TestRequestInit extends RequestInit {
  /**
   * The `Host` header to send, which `fetch` does not allow to override.
   * With it, the request is sent with `node:http`, and redirects are not
   * followed; the body can only be a string, a `URLSearchParams` or a `Buffer`.
   */
  host?: string;
}

/**
 * Build a test response.
 *
 * @param status The status code.
 * @param headers The response headers.
 * @param body The response body.
 * @param url The final URL.
 * @param redirected Whether a redirect was followed.
 * @returns The test response.
 */
const toTestResponse = (
  status: number,
  headers: Headers,
  body: string,
  url: string,
  redirected: boolean,
): TestResponse => {
  const contentType = headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();

  return {
    status,
    headers,
    contentType: contentType || undefined,
    setCookies: headers.getSetCookie(),
    body,
    url,
    redirected,
    json: <T = unknown>() => JSON.parse(body) as T,
  };
};

/**
 * Send a request with `node:http`, which allows any `Host` header.
 *
 * @param url The URL to request.
 * @param init The request options.
 * @param host The `Host` header.
 * @returns The response, with its body.
 */
const requestWithHost = (url: URL, init: RequestInit, host: string): Promise<TestResponse> => {
  const headers = Object.fromEntries(new Headers(init.headers));
  const { body } = init;
  if (body !== undefined && body !== null) {
    if (body instanceof URLSearchParams) {
      headers['content-type'] ??= 'application/x-www-form-urlencoded;charset=UTF-8';
    } else if (typeof body !== 'string' && !Buffer.isBuffer(body)) {
      throw new TypeError(
        'With the host option, the body must be a string, URLSearchParams or Buffer',
      );
    }
  }

  const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const req = send(
      url,
      {
        method: init.method ?? 'GET',
        headers: { ...headers, host },
        signal: init.signal ?? undefined,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('error', reject);
        res.on('end', () => {
          const responseHeaders = new Headers();
          for (let i = 0; i < res.rawHeaders.length; i += 2) {
            responseHeaders.append(res.rawHeaders[i] as string, res.rawHeaders[i + 1] as string);
          }
          resolve(
            toTestResponse(
              res.statusCode ?? 0,
              responseHeaders,
              Buffer.concat(chunks).toString('utf8'),
              url.href,
              false,
            ),
          );
        });
      },
    );
    req.on('error', reject);
    req.end(body instanceof URLSearchParams ? body.toString() : (body ?? undefined));
  });
};

/**
 * Send a request, and always read the whole response body.
 *
 * Reading the body matters: Fastify only closes the idle connections when a
 * server is closed, so a response whose body was not read can make closing the
 * instance wait for the keep-alive timeout (72 seconds).
 *
 * @param url The URL to request.
 * @param init The request options, as for `fetch`, and the `Host` header to send.
 * @returns The response, with its body.
 */
export const fetchText = async (
  url: string | URL,
  init: TestRequestInit = {},
): Promise<TestResponse> => {
  const { host, ...fetchInit } = init;
  if (host !== undefined) {
    return await requestWithHost(new URL(url), fetchInit, host);
  }

  const response = await fetch(url, fetchInit);
  const body = await response.text();
  return toTestResponse(response.status, response.headers, body, response.url, response.redirected);
};
