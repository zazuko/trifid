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
 * Send a request, and always read the whole response body.
 *
 * Reading the body matters: Fastify only closes the idle connections when a
 * server is closed, so a response whose body was not read can make closing the
 * instance wait for the keep-alive timeout (72 seconds).
 *
 * @param url The URL to request.
 * @param init The request options, as for `fetch`.
 * @returns The response, with its body.
 */
export const fetchText = async (url: string | URL, init?: RequestInit): Promise<TestResponse> => {
  const response = await fetch(url, init);
  const body = await response.text();
  const contentType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();

  return {
    status: response.status,
    headers: response.headers,
    contentType: contentType || undefined,
    body,
    url: response.url,
    redirected: response.redirected,
    json: <T = unknown>() => JSON.parse(body) as T,
  };
};
