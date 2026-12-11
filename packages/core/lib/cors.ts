import type { FastifyCorsOptions } from '@fastify/cors';

import type { TrifidCorsConfig } from '../types/index.ts';

/**
 * Turn a configured origin into the form browsers send in the `Origin`
 * header (`https://example.com`, `http://localhost:3000`), or `*`.
 *
 * @param value The configured origin.
 * @returns The normalized origin.
 */
const normalizeOrigin = (value: string): string => {
  const origin = value.trim();
  if (origin === '*') {
    return origin;
  }

  // An origin is a scheme, a host and an optional port, without any path
  const withoutSlash = origin.endsWith('/') ? origin.slice(0, -1) : origin;
  if (URL.canParse(withoutSlash)) {
    const url = new URL(withoutSlash);
    if (url.origin !== 'null' && url.origin.toLowerCase() === withoutSlash.toLowerCase()) {
      return url.origin;
    }
  }

  throw new Error(
    `server.cors.origins: '${value}' is not a valid origin, such as 'https://example.com'`,
  );
};

/**
 * Get the options of `@fastify/cors` from the `server.cors` configuration.
 *
 * - Without configuration, or with `true`, any origin can read the responses,
 *   without credentials (`Access-Control-Allow-Origin: *`).
 * - With `false`, CORS is disabled: no CORS header is sent.
 * - With `origins`, only these origins can read the responses; a string can
 *   hold several origins, separated by commas.
 * - With `credentials`, the browsers send the cookies and the authorization
 *   with the requests of the allowed origins; it needs a list of origins.
 *
 * @param config The `server.cors` configuration.
 * @returns The options of `@fastify/cors`, or `false` when CORS is disabled.
 */
export const getCorsOptions = (
  config: boolean | TrifidCorsConfig | undefined,
): FastifyCorsOptions | false => {
  if (config === false) {
    return false;
  }
  if (config === undefined || config === true) {
    return { origin: '*', credentials: false };
  }

  const rawOrigins =
    typeof config.origins === 'string' ? config.origins.split(',') : config.origins;
  const origins = (rawOrigins ?? [])
    .filter((origin) => origin.trim() !== '')
    .map((origin) => normalizeOrigin(origin));
  const credentials = config.credentials === true;
  const anyOrigin = origins.length === 0 || origins.includes('*');

  if (credentials && anyOrigin) {
    throw new Error(
      'server.cors.credentials needs a list of allowed origins in server.cors.origins, without `*`',
    );
  }

  if (anyOrigin) {
    return { origin: '*', credentials: false };
  }

  return { origin: [...new Set(origins)], credentials };
};
