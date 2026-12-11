/**
 * Remember the rendering options that a user gives in the query string, so
 * that they also apply to the next resources, with the
 * `persistRenderingOptions` option.
 */

import type { FastifyReply, FastifyRequest } from 'fastify';

/**
 * The name of the cookie that stores the rendering options.
 */
export const RENDERING_OPTIONS_COOKIE = 'entityRendererOptions';

/**
 * The query parameter that forgets the remembered rendering options.
 */
export const RESET_PARAMETER = 'resetRenderingOptions';

/**
 * How long the rendering options are remembered, in seconds: a month, as the
 * language of the user.
 */
const MAX_AGE = 60 * 60 * 24 * 30;

/**
 * The rendering options that can be remembered: the ones a query parameter
 * changes, with `true` or `false`.
 */
const BOOLEAN_OPTIONS = [
  'technicalCues',
  'compactMode',
  'simplifiedMode',
  'embedBlankNodes',
  'embedNamedNodes',
  'embedLists',
  'debug',
  'showNamedGraphs',
];

/**
 * Keep the valid rendering options of a set of values: `true` or `false` for
 * the boolean options, and a number for `maxLevel`.
 *
 * @param values The values, such as the query parameters of a request.
 * @returns The valid rendering options, as strings.
 */
export const pickRenderingOptions = (values: Record<string, unknown>): Record<string, string> => {
  const options: Record<string, string> = {};
  for (const name of BOOLEAN_OPTIONS) {
    const value = values[name];
    if (value === 'true' || value === 'false') {
      options[name] = value;
    }
  }
  if (typeof values.maxLevel === 'string' && /^\d{1,3}$/.test(values.maxLevel)) {
    options.maxLevel = values.maxLevel;
  }
  return options;
};

/**
 * Read the rendering options stored in the cookie of a request.
 *
 * @param request The request.
 * @returns The stored rendering options.
 */
const readStoredOptions = (request: FastifyRequest): Record<string, string> => {
  const cookie = request.cookies[RENDERING_OPTIONS_COOKIE];
  if (!cookie) {
    return {};
  }
  return pickRenderingOptions(Object.fromEntries(new URLSearchParams(cookie)));
};

/**
 * Append a value to the `Vary` header of a reply, unless it is already there.
 *
 * @param reply The reply.
 * @param name The name of the request header that the response depends on.
 */
const addVary = (reply: FastifyReply, name: string) => {
  const current = reply.getHeader('vary');
  const values = (Array.isArray(current) ? current.join(',') : String(current ?? ''))
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (!values.some((value) => value === '*' || value.toLowerCase() === name.toLowerCase())) {
    reply.header('vary', [...values, name].join(', '));
  }
};

/**
 * Tell whether a request asks to forget the remembered rendering options:
 * `?resetRenderingOptions`, or `?resetRenderingOptions=true`.
 *
 * @param query The query of the request.
 * @returns Whether the remembered options are forgotten.
 */
const isReset = (query: Record<string, unknown>): boolean => {
  const value = query[RESET_PARAMETER];
  return value === '' || value === 'true';
};

/**
 * Remember the rendering options of a request, and apply the remembered ones.
 *
 * The valid rendering options given in the query string are stored in a
 * cookie, with the ones stored earlier. The stored options are then added to
 * the query of the request, unless the request gives them, so that the
 * rendering uses them as if they were given.
 *
 * With `resetRenderingOptions`, the options stored earlier are forgotten: only
 * the ones given in the same query string are applied, and stored.
 *
 * @param request The request; its `query` is replaced.
 * @param reply The reply, to set the cookie.
 */
export const persistRenderingOptions = (request: FastifyRequest, reply: FastifyReply): void => {
  const query = (request.query ?? {}) as Record<string, unknown>;
  const reset = isReset(query);
  const stored = reset ? {} : readStoredOptions(request);
  const given = pickRenderingOptions(query);
  const cookieOptions = { path: '/', httpOnly: true, sameSite: 'lax' } as const;

  if (Object.keys(given).length > 0) {
    reply.setCookie(
      RENDERING_OPTIONS_COOKIE,
      new URLSearchParams({ ...stored, ...given }).toString(),
      { ...cookieOptions, maxAge: MAX_AGE },
    );
  } else if (reset && request.cookies[RENDERING_OPTIONS_COOKIE] !== undefined) {
    reply.clearCookie(RENDERING_OPTIONS_COOKIE, cookieOptions);
  }

  request.query = { ...stored, ...query };

  // The page depends on the cookie: a cache has to keep a page for each value
  addVary(reply, 'Cookie');
};
