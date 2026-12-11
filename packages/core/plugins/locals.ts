import type { FastifyReply, FastifyRequest } from 'fastify';

import type { TrifidPlugin } from '../types/index.ts';

/**
 * The languages used when `globals.languages` does not set them.
 */
const DEFAULT_SUPPORTED_LANGUAGES = ['en', 'fr', 'de', 'it'];

/**
 * Where the language of a request comes from:
 *
 * - `query`: the `lang` query parameter;
 * - `cookie`: the `i18n` cookie, set by an earlier `lang` query parameter;
 * - `header`: the `Accept-Language` header, the preferences of the browser;
 * - `default`: the default language, as the request gives no language.
 */
export type LanguageSource = 'query' | 'cookie' | 'header' | 'default';

/**
 * The languages of the instance.
 */
interface Languages {
  /** The language of the requests that give none of the supported languages. */
  defaultLanguage: string;
  /** The languages a request can select, the default one first. */
  supportedLanguages: string[];
}

/**
 * Read the `languages` configuration: `default`, and `supported`.
 *
 * Without `default`, the first supported language is the default one.
 *
 * @param value The `languages` configuration, from `globals.languages`.
 * @returns The languages of the instance.
 */
export const parseLanguages = (value: unknown): Languages => {
  if (value !== undefined && (typeof value !== 'object' || value === null)) {
    throw new Error('`globals.languages` should be an object, with `default` and `supported`');
  }
  const { default: configuredDefault, supported = DEFAULT_SUPPORTED_LANGUAGES } = (value ?? {}) as {
    default?: unknown;
    supported?: unknown;
  };

  if (
    !Array.isArray(supported) ||
    supported.length === 0 ||
    !supported.every((language) => typeof language === 'string' && language !== '')
  ) {
    throw new Error('`globals.languages.supported` should be a non-empty list of language codes');
  }
  const defaultLanguage = configuredDefault ?? supported[0];
  if (typeof defaultLanguage !== 'string' || !supported.includes(defaultLanguage)) {
    throw new Error(
      `\`globals.languages.default\` should be one of the supported languages (${supported.join(', ')})`,
    );
  }

  return {
    defaultLanguage,
    supportedLanguages: [
      defaultLanguage,
      ...supported.filter((language: string) => language !== defaultLanguage),
    ],
  };
};

/**
 * Get the primary subtag of a language tag, such as `fr` for `fr-CH`.
 *
 * @param language The language tag.
 * @returns Its primary subtag, in lower case.
 */
const primarySubtag = (language: string): string =>
  (language.split('-')[0] ?? '').trim().toLowerCase();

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

const factory: TrifidPlugin = async (trifid) => {
  const { config, logger, server } = trifid;
  const { defaultLanguage, supportedLanguages } = parseLanguages(config.languages);

  const oneMonthSeconds = 60 * 60 * 24 * 30; // `maxAge` of cookies is in seconds

  /**
   * Find a supported language, whatever its case.
   *
   * @param value The language to find.
   * @returns The supported language, as configured, or `undefined`.
   */
  const findSupported = (value: unknown): string | undefined => {
    if (typeof value !== 'string' || value === '') {
      return undefined;
    }
    const lowerCase = value.toLowerCase();
    return supportedLanguages.find((language) => language.toLowerCase() === lowerCase);
  };

  /**
   * Select the language of a request: the `lang` query parameter, then the
   * `i18n` cookie, then the best supported language of the `Accept-Language`
   * header, and then the default language.
   *
   * @param request The request.
   * @returns The language, and where it comes from.
   */
  const selectLanguage = (request: FastifyRequest): [string, LanguageSource] => {
    const fromQuery = findSupported((request.query as { lang?: unknown } | undefined)?.lang);
    if (fromQuery) {
      return [fromQuery, 'query'];
    }
    const fromCookie = findSupported(request.cookies.i18n);
    if (fromCookie) {
      return [fromCookie, 'cookie'];
    }
    // A language matched by `*` only is no preference: the default language
    // comes first in the supported languages, so that `*` selects it too
    const accepts = request.accepts();
    const fromHeader = accepts.language(supportedLanguages);
    if (typeof fromHeader === 'string') {
      const primary = primarySubtag(fromHeader);
      const requested = accepts.languages().filter((language) => language !== '*');
      if (requested.some((language) => primarySubtag(language) === primary)) {
        return [fromHeader, 'header'];
      }
    }
    return [defaultLanguage, 'default'];
  };

  /**
   * Hook to configure the language in the locals.
   *
   * @param request Request.
   * @param reply Reply.
   * @param done Done function.
   */
  const onRequestHookHandler = (
    request: FastifyRequest,
    reply: FastifyReply,
    done: (err?: Error) => void,
  ) => {
    const session = request.session;
    const [language, source] = selectLanguage(request);
    session.set('defaultLanguage', defaultLanguage);
    session.set('supportedLanguages', supportedLanguages);
    session.set('currentLanguage', language);
    session.set('languageSource', source);

    if (source === 'query') {
      logger.debug(`set default language to '${language}'`);
      reply.setCookie('i18n', language, { maxAge: oneMonthSeconds, path: '/' });
    }

    if (!session.has('t') || typeof session.get('t') !== 'function') {
      /**
       * Dummy translation function.
       *
       * @param x Translation key.
       * @returns Translation value.
       */
      const t = (x: string): string => {
        const translation = x.substring(x.indexOf(':') + 1);
        logger.debug(`translation value: ${translation}`);
        return translation;
      };
      session.set('t', t);
    }

    done();
  };
  server.addHook('onRequest', onRequestHookHandler);

  // The pages are written in the language of the request, which can come from
  // the `Accept-Language` header: a cache has to keep a page for each language
  server.addHook('onSend', async (_request, reply, payload) => {
    const contentType = reply.getHeader('content-type');
    if (typeof contentType === 'string' && contentType.startsWith('text/html')) {
      addVary(reply, 'Accept-Language');
    }
    return payload;
  });
};

export default factory;
